/** USDC and XLM have 7 decimals on Stellar; chain amounts are integer stroops. */
const STROOPS_PER_UNIT = 10_000_000n;

/** The exact amount without thousands separators: a whole one as "-1200", any other with 2 to 7 decimals as "1200.50". */
export function plainStroops(stroops: bigint): string {
  const digits = (stroops < 0n ? -stroops : stroops).toString().padStart(8, "0");
  const decimals =
    stroops % STROOPS_PER_UNIT === 0n ? "" : `.${digits.slice(-7).replace(/0{1,5}$/, "")}`;
  return `${stroops < 0n ? "-" : ""}${digits.slice(0, -7)}${decimals}`;
}

/** Parses a typed USDC or XLM amount with up to 7 decimals into stroops; `null` when it is not a positive amount. A comma
counts only as a thousands separator, so "1,5" is refused and never read as 15. */
export function parseUsdc(text: string): bigint | null {
  const match = /^(\d+|\d{1,3}(?:,\d{3})+)?(?:\.(\d{1,7}))?$/.exec(text.trim());
  if (!match) return null;
  const stroops =
    BigInt((match[1] ?? "0").replaceAll(",", "")) * STROOPS_PER_UNIT +
    BigInt((match[2] ?? "").padEnd(7, "0"));
  return stroops > 0n ? stroops : null;
}
