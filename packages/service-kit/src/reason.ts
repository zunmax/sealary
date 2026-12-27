const MAX_LENGTH = 200;

/** Why something failed, in one short line for the log. */
export function reasonOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\n[^]*$/, "").slice(0, MAX_LENGTH);
}
