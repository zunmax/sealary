/** Stellar's public archive of closed ledgers, which goes back to the last testnet reset. It holds one zstd file of
`LedgerCloseMetaBatch` XDR per ledger, and runs up to an hour behind the network. */
import { zstdDecompressSync } from "node:zlib";
import { StrKey, xdr } from "@stellar/stellar-sdk";

import { ARCHIVE_URL } from "./config";
import type { EventFilter } from "./event-filter";
import { indexedEvent, type IndexedEvent } from "./indexed-event";
import { eventId } from "./paging-token";

const LEDGERS_PER_FOLDER = 64_000;
const REQUEST_TIMEOUT_MS = 30_000;

/** Names start with the ledger counted down from the highest number, so a listing shows the newest first. */
const countedDown = (ledger: number): string =>
  (0xffffffff - ledger).toString(16).toUpperCase().padStart(8, "0");

function ledgerUrl(ledger: number): string {
  const first = ledger - (ledger % LEDGERS_PER_FOLDER);
  const folder = `${countedDown(first)}--${first}-${first + LEDGERS_PER_FOLDER - 1}`;
  return `${ARCHIVE_URL}/${folder}/${countedDown(ledger)}--${ledger}.xdr.zst`;
}

async function readLedger(ledger: number): Promise<Buffer> {
  const res = await fetch(ledgerUrl(ledger), { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`The archive did not send ledger ${ledger} (HTTP ${res.status}).`);
  return zstdDecompressSync(Buffer.from(await res.arrayBuffer()));
}

/** The events in `ledger` that `filter` wants, the same as the RPC gave them while it held the ledger. */
export async function archivedEvents(ledger: number, filter: EventFilter): Promise<IndexedEvent[]> {
  const file = await readLedger(ledger);
  if (!filter.mayBeIn(file)) return [];
  const [meta] = xdr.LedgerCloseMetaBatch.fromXdr(file).ledgerCloseMetas;
  if (!meta) throw new Error(`The archive's file of ledger ${ledger} is empty.`);
  const { ledgerHeader, txProcessing } = meta.value;
  const closedAt = Number(ledgerHeader.header.scpValue.closeTime);
  const events: IndexedEvent[] = [];
  for (const [tx, { result, txApplyProcessing }] of txProcessing.entries()) {
    if (txApplyProcessing.type !== "v4")
      throw new Error(`Ledger ${ledger} is in the unknown format ${txApplyProcessing.type}.`);
    for (const [op, { events: emitted }] of txApplyProcessing.v4.operations.entries()) {
      for (const [ev, { type, contractId, body }] of emitted.entries()) {
        if (type.name !== "contract" || !contractId) continue;
        const contract = StrKey.encodeContract(contractId.value);
        const { topics, data: value } = body.value;
        if (!filter.wants(contract, topics)) continue;
        const id = eventId(ledger, tx + 1, op, ev);
        const txHash = String(result.transactionHash);
        events.push(indexedEvent({ id, contract, ledger, closedAt, txHash, topics, value }));
      }
    }
  }
  return events;
}
