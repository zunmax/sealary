import { z } from "zod";

const REQUEST_TIMEOUT_MS = 10_000;

const problem = z.object({ detail: z.string() });

type RequestOptions = {
  /** Sent as JSON with a POST request. */
  body?: unknown;
  timeoutMs?: number;
  /** What to do when no answer comes, or one that tells nothing, such as that of a server in between. */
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
  const noAnswer = (cause: unknown) =>
    new Error(`The relayer did not answer. ${unanswered}`, { cause });
  const post = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
  const res = await fetch(`${relayerUrl.replace(/\/$/, "")}${path}`, {
    ...(body === undefined ? {} : post),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((cause) => {
    throw noAnswer(cause);
  });
  const answer: unknown = await res.json().catch(() => null);
  const refusal = res.ok ? null : problem.safeParse(answer).data;
  if (refusal) throw new Error(refusal.detail);
  const parsed = schema.safeParse(answer);
  if (!res.ok || !parsed.success) throw noAnswer(parsed.error ?? new Error(`HTTP ${res.status}`));
  return parsed.data;
}
