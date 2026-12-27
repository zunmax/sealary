import { scValToNative, type rpc } from "@stellar/stellar-sdk";
import { cursorLedger, naturalEventId } from "stellar-confidential-token-sdk";
import { z } from "zod";

import { fromHex } from "../crypto/encryption";
import type { History } from "./events";
import type { SealaryClient } from "./network";
import { parseFrom } from "./outside-data";

/** The RPC rejects a start below its retention floor, which moves on while the indexer is read. */
const RPC_SEAM_MARGIN = 60;
const RPC_PAGE = 1000;

/** One event of a contract, with its topics and value as plain values: text, bigint, number, bytes or an object. */
export type ContractEvent = {
  /** The same as the `cursor` of a token event of the SDK, whichever server it came from. */
  id: string;
  topics: unknown[];
  value: unknown;
  txHash: string;
  at: number;
};

const indexedPage = z.object({
  events: z.array(
    z.object({
      id: z.string(),
      topic: z.array(z.unknown()),
      value: z.unknown(),
      txHash: z.string(),
      ledgerClosedAt: z.string(),
    }),
  ),
  cursor: z.string().nullable(),
});
const text = z.string();
const vec = z.array(z.unknown());
const map = z.array(z.object({ key: z.unknown(), val: z.unknown() }));

/** The RPC's id is `<toid>-<event index>`, and the last 12 bits of the toid are the operation. */
function rpcEventId(id: string, txHash: string): string {
  const [toid = "0", event = "0"] = id.split("-");
  return naturalEventId({
    ledger: cursorLedger(id),
    txHash,
    opIndex: Number(BigInt(toid) & 0xfffn),
    eventIndex: Number(event),
  });
}

/** The indexer's id is `<ledger>-<transaction>-op-<operation>-event-<event index>`. */
const indexedEventId = (id: string): string => id.replace(/-(op|event)-/g, "-");

const unixSeconds = (date: string): number => Math.floor(Date.parse(date) / 1000);

/** A value as the indexer serves it, tagged with its type, as the plain value `scValToNative` gives for the same one. */
function untagged(json: unknown): unknown {
  if (json === null || typeof json !== "object") return null;
  const [tag, value] = Object.entries(json)[0] ?? [];
  switch (tag) {
    case "bytes":
      return fromHex(text.parse(value));
    case "u64":
    case "i64":
    case "u128":
    case "i128":
      return BigInt(text.parse(value));
    case "vec":
      return vec.parse(value).map(untagged);
    case "map":
      return Object.fromEntries(
        map.parse(value).map(({ key, val }) => [String(untagged(key)), untagged(val)]),
      );
    default:
      return value;
  }
}

/** The topics of the events to ask the RPC for, each as base64 XDR or "*". The indexer does not filter by topics, only by
an `account` that they name, so `parse` still gets other events and has to leave them out. */
type Wanted = { topics: string[][]; account?: string };

type Page<T> = { entries: T[]; cursor: string | undefined };

/** Reads the events of one contract since the deployment, in chain order, keeping what `parse` makes of each. */
export class ContractLog<T> {
  private seen: Page<T> = { entries: [], cursor: undefined };

  constructor(
    readonly history: History,
    readonly contract: string,
    private readonly parse: (event: ContractEvent) => T | null,
    private readonly wanted: Wanted,
  ) {}

  /** All events. Those read once stay in memory, so each later read fetches only new ones. */
  async read(): Promise<T[]> {
    const { entries, cursor } = this.seen;
    const next = await this.readAfter(cursor);
    this.seen = { entries: [...entries, ...next.entries], cursor: next.cursor };
    return this.seen.entries;
  }

  /** Events after `cursor`, or since the deployment without one. The RPC keeps about 7 days and refuses a cursor older
  than that, so the indexer covers what came before. Without an indexer, those events cannot be read. */
  async readAfter(cursor: string | undefined): Promise<Page<T>> {
    const { client, indexerUrl } = this.history;
    const from = cursor ? cursorLedger(cursor) + 1 : client.deployment.fromLedger;
    const seam = (await client.server.getHealth()).oldestLedger + RPC_SEAM_MARGIN;
    if (from >= seam) return this.fromRpc(cursor ?? from);
    const older = indexerUrl ? await this.fromIndexer(indexerUrl, from, seam - 1) : [];
    const recent = await this.fromRpc(seam);
    return { entries: [...older, ...recent.entries], cursor: recent.cursor };
  }

  private add(entries: T[], event: ContractEvent): void {
    const entry = this.parse(event);
    if (entry !== null) entries.push(entry);
  }

  /** Events after the cursor `from`, or from the ledger `from`, with the cursor to continue from next time. */
  private async fromRpc(from: string | number): Promise<Page<T>> {
    const client: SealaryClient = this.history.client;
    const { topics } = this.wanted;
    const filters: rpc.Api.EventFilter[] = [
      { type: "contract", contractIds: [this.contract], topics },
    ];
    const startLedger = Number(from);
    const entries: T[] = [];
    let cursor = typeof from === "string" ? from : undefined;
    for (;;) {
      const page = await client.server.getEvents(
        cursor ? { filters, cursor, limit: RPC_PAGE } : { filters, startLedger, limit: RPC_PAGE },
      );
      for (const { id, topic, value, txHash, ledgerClosedAt } of page.events) {
        this.add(entries, {
          id: rpcEventId(id, txHash),
          topics: topic.map((t): unknown => scValToNative(t)),
          value: scValToNative(value),
          txHash,
          at: unixSeconds(ledgerClosedAt),
        });
      }
      /** The RPC scans a bounded window per call, so a short page is not the end; the cursor reaching the head is. */
      if (
        !page.cursor ||
        page.cursor === cursor ||
        cursorLedger(page.cursor) >= page.latestLedger
      ) {
        return { entries, cursor: page.cursor || cursor };
      }
      cursor = page.cursor;
    }
  }

  private async fromIndexer(
    indexerUrl: string,
    startLedger: number,
    endLedger: number,
  ): Promise<T[]> {
    const { account } = this.wanted;
    const path = `${account ? `accounts/${account}/` : ""}contracts/${this.contract}/events`;
    const url = new URL(path, indexerUrl.replace(/\/?$/, "/"));
    url.searchParams.set("startLedger", String(startLedger));
    url.searchParams.set("endLedger", String(endLedger));
    const entries: T[] = [];
    for (;;) {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`The indexer did not answer (HTTP ${res.status}).`);
      const page = parseFrom("The indexer", indexedPage, await res.json());
      for (const { id, topic, value, txHash, ledgerClosedAt } of page.events) {
        this.add(entries, {
          id: indexedEventId(id),
          topics: topic.map(untagged),
          value: untagged(value),
          txHash,
          at: unixSeconds(ledgerClosedAt),
        });
      }
      if (!page.cursor) return entries;
      /** Cursors sort in chain order. One that does not move on within the range would keep this reading forever. */
      if (
        page.cursor <= (url.searchParams.get("cursor") ?? "") ||
        cursorLedger(page.cursor) > endLedger
      )
        throw new Error("The indexer lost its place in the list of events. Try again.");
      url.searchParams.set("cursor", page.cursor);
    }
  }
}
