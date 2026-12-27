import { plainStroops } from "@sealary/sdk/agents";

export { parseUsdc, plainStroops } from "@sealary/sdk/agents";

const amountFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  trailingZeroDisplay: "stripIfInteger",
});

/** Rounded to two decimals, or none when that is a whole number. */
export const formatAmount = (value: number) => amountFormat.format(value);
export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

/** The name the reader knows an address by, or the address shortened; empty for a movement with no other side. */
export const addressLabel = (address: string | null, names: Record<string, string>) =>
  address === null ? "" : (names[address] ?? shortAddress(address));

/** A rounded number, for charts and summary tiles; `formatStroops` is exact. */
export const fromStroops = (stroops: bigint) => Number(stroops) / 1e7;

/** Two decimals, so the figure fits a summary tile. */
export const roundedStroops = (stroops: bigint) => formatAmount(fromStroops(stroops));

/** The exact amount: a whole one as "1,200", any other with 2 to 7 decimals as "1,200.50". */
export const formatStroops = (stroops: bigint) =>
  plainStroops(stroops).replace(/\d+/, (whole) => whole.replace(/\B(?=(\d{3})+$)/g, ","));

/** Stroops rounded down to two decimals: fees leave XLM with seven, which say nothing to its owner. */
export const wholeCents = (stroops: bigint) => stroops - (stroops % 100_000n);

const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
/** A ledger close time (Unix seconds) in the reader's time zone. */
export const formatDateTime = (unixSeconds: number) =>
  dateTimeFormat.format(new Date(unixSeconds * 1000));

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
/** The two halves of {@link formatDateTime}, for a column that puts one under the other. */
export const formatDay = (unixSeconds: number) => dayFormat.format(new Date(unixSeconds * 1000));
export const formatTime = (unixSeconds: number) => timeFormat.format(new Date(unixSeconds * 1000));

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => [...part][0])
    .join("")
    .toUpperCase();
