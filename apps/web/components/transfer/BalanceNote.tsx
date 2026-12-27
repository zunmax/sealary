import { formatStroops } from "@/lib/format";

/** A balance in a leg's head; `amount` is in stroops, or `null` while it is being read. */
export function BalanceNote({ label, amount }: { label: string; amount: bigint | null }) {
  return (
    <span className="num">
      {label}: {amount === null ? "…" : formatStroops(amount)}
    </span>
  );
}
