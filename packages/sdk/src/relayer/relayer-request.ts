import { z } from "zod";

import { parseFrom } from "../stellar/outside-data";

const REQUEST_TIMEOUT_MS = 10_000;

const problem = z.object({ detail: z.string() });

type RequestOptions = {
  /** Sent as JSON with a POST request. */
  body?: unknown;
  timeoutMs?: number;
  /** What to do when no answer comes. */
  unanswered?: string;
};

/** What the relayer at `relayerUrl` answers at `path`, as `schema` describes it. Throws its own words when it refuses. */
export async function askRelayer<T>(
  relayerUrl: string,
  path: string,
  schema: z.ZodType<T>,
  {
    body,
    timeoutMs = REQUEST_TIMEOUT_MS,
    unanswered = "Try again in a moment.",
  }: RequestOptions = {},
): Promise<T> {
  const post = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
  const res = await fetch(`${relayerUrl.replace(/\/$/, "")}${path}`, {
    ...(body === undefined ? {} : post),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((cause) => {
    throw new Error(`The relayer did not answer. ${unanswered}`, { cause });
  });
  const answer: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new Error(parseFrom("The relayer", problem, answer).detail);
  return parseFrom("The relayer", schema, answer);
}
