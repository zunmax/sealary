const MAX_LENGTH = 200;

/** Transaction hashes and Stellar addresses, which would tell in the log who did something. */
const IDENTIFIERS = /(0x)?[0-9a-f]{64}|\b[GC][A-Z2-7]{55}\b/gi;

/** Why something failed, in one short line for the log. */
export function reasonOf(error: unknown): string {
  /** The Stellar SDK throws an error of the RPC as a plain object that carries a `message`. */
  const { message } = (error ?? {}) as { message?: unknown };
  const text = typeof message === "string" ? message : String(error);
  return text
    .replace(/\n[^]*$/, "")
    .replace(IDENTIFIERS, "...")
    .slice(0, MAX_LENGTH);
}
