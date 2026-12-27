import { Address, Horizon, NotFoundError, xdr } from "@stellar/stellar-sdk";

import { burnOrigin, type BurnOrigin } from "../bridge/bridge";
import { ContractLog } from "../stellar/contract-events";
import type { History } from "../stellar/events";
import { horizonStart, type SealaryClient } from "../stellar/network";
import { toStroops } from "../stellar/usdc";

/** `bought` is USDC paid for with the wallet's own XLM on Stellar's exchange. */
export type PublicActivityKind = "received" | "sent" | "bought";

/** One movement of XLM or USDC in a wallet, which anyone can read on Stellar. */
export type PublicActivity = {
  id: string;
  kind: PublicActivityKind;
  /** Which of the addresses read for this activity it belongs to. */
  holder: string;
  asset: "XLM" | "USDC";
  /** In stroops. */
  amount: bigint;
  /** The other address; `null` when there is none, as for a purchase. */
  counterparty: string | null;
  /** Where USDC that the bridge paid out came from. */
  origin?: BurnOrigin;
  txHash: string;
  /** Unix seconds. */
  at: number;
};

/** The public movements read so far, to continue from later. */
export type PublicActivityLog = {
  /** Where Horizon's list was read up to. */
  cursor?: string;
  /** Oldest first. */
  entries: PublicActivity[];
};

/** The log to start {@link syncPublicActivity} with. */
export const emptyPublicActivityLog = (): PublicActivityLog => ({ entries: [] });

/** The most records Horizon returns at a time. */
const PAGE_SIZE = 200;

type PaymentRecord = Awaited<
  ReturnType<ReturnType<Horizon.Server["payments"]>["call"]>
>["records"][number];
type HorizonAsset = { asset_type: string; asset_code?: string; asset_issuer?: string };
type Movement = Omit<PublicActivity, "id" | "txHash" | "at">;

const { OperationResponseType } = Horizon.HorizonApi;

/** Horizon answers with an error for a wallet that never existed, such as the fee wallet of an account without gas. */
function noneIfUnknown(error: unknown): null {
  if (error instanceof NotFoundError) return null;
  throw error;
}

/** A copy of `log` with the XLM and USDC movements of `holders` since its cursor, or since the deployment, in the
transactions `wallet` took part in; what they send each other is left out. Horizon keeps no history for a contract, so a
Sealary account's comes from the wallet that pays its fees. */
export async function syncPublicActivity(
  client: SealaryClient,
  wallet: string,
  log: PublicActivityLog,
  holders = [wallet],
): Promise<PublicActivityLog> {
  const entries = [...log.entries];
  let cursor = log.cursor ?? horizonStart(client.deployment).toString();
  for (;;) {
    const page = await client.horizon
      .payments()
      .forAccount(wallet)
      .order("asc")
      .limit(PAGE_SIZE)
      .cursor(cursor)
      .call()
      .catch(noneIfUnknown);
    const records = page?.records ?? [];
    for (const record of records) entries.push(...(await entriesOf(client, holders, record)));
    cursor = records.at(-1)?.paging_token ?? cursor;
    if (records.length < PAGE_SIZE) return { cursor, entries };
  }
}

/** The public USDC of a Sealary account that moved in transactions the relayer sent, which Horizon lists under none of its
wallets. They are found by the fee that each of them pays to Sealary, which is 0 for a free one. */
export class RelayedActivity {
  /** What the first `transactions` relayed transactions moved. */
  private seen: { entries: PublicActivity[]; transactions: number } = {
    entries: [],
    transactions: 0,
  };
  private readonly fees: ContractLog<string>;

  constructor(
    private readonly history: History,
    private readonly account: string,
  ) {
    const { underlying, treasury } = history.client.deployment;
    const topic = (val: xdr.ScVal) => val.toXdr("base64");
    this.fees = new ContractLog(history, underlying, ({ txHash }) => txHash, {
      account,
      topics: [
        [
          topic(xdr.ScVal.scvSymbol("transfer")),
          topic(new Address(account).toScVal()),
          topic(new Address(treasury).toScVal()),
          "*",
        ],
      ],
    });
  }

  /** Everything found so far, oldest first. Later calls ask only for transactions that are new. */
  async read(): Promise<PublicActivity[]> {
    const { client } = this.history;
    const hashes = await this.fees.read();
    /** Kept apart until the end, because two reads can run at once. */
    let { transactions } = this.seen;
    const entries = [...this.seen.entries];
    for (const hash of hashes.slice(transactions)) {
      const page = await client.horizon.payments().forTransaction(hash).call().catch(noneIfUnknown);
      /** Horizon is a few seconds behind the RPC, so the next read asks again. */
      if (!page) break;
      for (const record of page.records)
        entries.push(...(await entriesOf(client, [this.account], record)));
      transactions++;
    }
    this.seen = { entries, transactions };
    return entries;
  }
}

/** What the operation of `record` moved into or out of `holders`. */
async function entriesOf(
  client: SealaryClient,
  holders: string[],
  record: PaymentRecord,
): Promise<PublicActivity[]> {
  const at = Math.floor(Date.parse(record.created_at) / 1000);
  return (await movements(client, holders, record)).map((movement, i) => ({
    ...movement,
    id: `${record.id}-${i}`,
    txHash: record.transaction_hash,
    at,
  }));
}

/** XLM, as a decimal string, that closing an account sent on. Horizon names it only in the operation's effects. */
async function mergedAmount(client: SealaryClient, operation: string): Promise<string> {
  const { records } = await client.horizon.effects().forOperation(operation).call();
  const credit = records.find((effect) => effect.type === "account_credited") as
    { amount?: string } | undefined;
  return credit?.amount ?? "0";
}

async function movements(
  client: SealaryClient,
  holders: string[],
  record: PaymentRecord,
): Promise<Movement[]> {
  const { usdc } = client.deployment;
  const held = (address: string) => holders.includes(address);
  const assetOf = ({
    asset_type,
    asset_code,
    asset_issuer,
  }: HorizonAsset): Movement["asset"] | null =>
    asset_type === "native"
      ? "XLM"
      : asset_code === usdc.code && asset_issuer === usdc.issuer
        ? "USDC"
        : null;
  const between = (
    from: string,
    to: string,
    asset: Movement["asset"] | null,
    amount: string,
  ): Movement[] => {
    const stroops = toStroops(amount);
    if (asset === null || stroops === 0n || held(from) === held(to)) return [];
    const [kind, holder, counterparty] = held(to)
      ? (["received", to, from] as const)
      : (["sent", from, to] as const);
    return [{ kind, holder, asset, amount: stroops, counterparty }];
  };

  switch (record.type) {
    case OperationResponseType.createAccount:
      return between(record.funder, record.account, "XLM", record.starting_balance);
    case OperationResponseType.accountMerge:
      return between(
        record.source_account,
        record.into,
        "XLM",
        await mergedAmount(client, record.id),
      );
    case OperationResponseType.payment:
      return between(record.from, record.to, assetOf(record), record.amount);
    case OperationResponseType.pathPayment:
    case OperationResponseType.pathPaymentStrictSend: {
      const asset = assetOf(record);
      if (record.from === record.to) {
        return asset === "USDC"
          ? [
              {
                kind: "bought",
                holder: record.to,
                asset,
                amount: toStroops(record.amount),
                counterparty: null,
              },
            ]
          : [];
      }
      /** The two sides can hold different assets, so a sender sees what left and a recipient what arrived. */
      if (held(record.to)) return between(record.from, record.to, asset, record.amount);
      const paidIn = {
        asset_type: record.source_asset_type,
        asset_code: record.source_asset_code,
        asset_issuer: record.source_asset_issuer,
      };
      return between(record.from, record.to, assetOf(paidIn), record.source_amount);
    }
    case OperationResponseType.invokeHostFunction: {
      const moved = (record.asset_balance_changes ?? []).flatMap((change) =>
        between(change.from, change.to, assetOf(change), change.amount),
      );
      const { contract } = client.deployment.bridge;
      if (!moved.some(({ counterparty }) => counterparty === contract)) return moved;
      const origin =
        burnOrigin(
          client,
          record.parameters.map(({ value }) => xdr.ScVal.fromXdr(value, "base64")),
        ) ?? undefined;
      return moved.map((movement) =>
        movement.counterparty === contract ? { ...movement, origin } : movement,
      );
    }
    default:
      return [];
  }
}
