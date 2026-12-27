/** The RPC's event ids and cursors, which are both `<toid>-<event index>` in fixed width, so they sort in chain order. The
toid holds the ledger, then 20 bits for the transaction and 12 for the operation. */

const LAST_INDEX = 0xffffffffn;

const token = (toid: bigint, index: bigint): string =>
  `${String(toid).padStart(19, "0")}-${String(index).padStart(10, "0")}`;

function parseToken(text: string): bigint {
  const toid = /^(\d+)(?:-\d+)?$/.exec(text)?.[1];
  if (toid === undefined) throw new Error(`The RPC sent an unknown paging token: ${text}`);
  return BigInt(toid);
}

export const cursorLedger = (cursor: string): number => Number(parseToken(cursor) >> 32n);

/** The position in its ledger and transaction of the event `id`. The confidential-token SDK derives the same two numbers
from an RPC id, so an event has one identity whichever source it comes from. */
export const eventPosition = (id: string): { op: number; ev: number } => ({
  op: Number(parseToken(id) & 0xfffn),
  ev: Number(id.split("-")[1] ?? 0),
});

/** The id the RPC gives event `ev` of operation `op`; `tx` counts the ledger's transactions from 1, as they were applied. */
export const eventId = (ledger: number, tx: number, op: number, ev: number): string =>
  token((BigInt(ledger) << 32n) | (BigInt(tx) << 12n) | BigInt(op), BigInt(ev));

/** The cursor behind everything in `ledger`, as the RPC writes it. */
export const endOfLedger = (ledger: number): string =>
  token((BigInt(ledger + 1) << 32n) - 1n, LAST_INDEX);
