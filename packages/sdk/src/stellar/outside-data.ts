import type { z } from "zod";

/** `value` as `schema` describes it. Throws a message that names `source`, where the value came from. */
export function parseFrom<T>(source: string, schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new Error(`${source} sent something Sealary cannot read. Try again later.`, {
      cause: parsed.error,
    });
  return parsed.data;
}

const UNKNOWN_FORMAT = "This encrypted data uses an unknown format.";

function jsonIn(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    /** The parser's own error quotes the decrypted text, so it is not passed on as the cause. */
    throw new Error(UNKNOWN_FORMAT);
  }
}

/** The JSON text in `bytes`, which were stored or sent encrypted, as `schema` describes it. Throws when it is anything else. */
export function parseJsonBytes<T>(schema: z.ZodType<T>, bytes: Uint8Array): T {
  const parsed = schema.safeParse(jsonIn(bytes));
  if (!parsed.success) throw new Error(UNKNOWN_FORMAT, { cause: parsed.error });
  return parsed.data;
}
