import type { IncomingMessage } from "node:http";
import type { z } from "zod";

import { parseJson, readBody } from "./http";

/** A request refused for a reason the sender can act on; `retryAfter` is in seconds. */
export class Refused extends Error {
  override readonly name = "Refused";

  constructor(
    readonly status: number,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** `value` as `schema` describes it, or a refusal that says what to send instead. */
export function parseAs<T>(schema: z.ZodType<T>, value: unknown, expected: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Refused(400, expected);
  return parsed.data;
}

/** The JSON body of `req`, or a refusal when it is longer than `maxBytes`. */
export async function readJson(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const text = await readBody(req, maxBytes);
  if (text === null) throw new Refused(413, "The request is too large.");
  return parseJson(text);
}
