import type { rpc } from "@stellar/stellar-sdk";
import { z } from "zod";

import { backoff } from "./backoff";

type HttpClient = rpc.Server["httpClient"];
type HttpRequest = Parameters<HttpClient["makeRequest"]>[0];

const RETRIES = 3;
const FIRST_PAUSE_MS = 500;
/** A server that asks for a longer pause gets no further tries. */
const LONGEST_PAUSE_MS = 10_000;

/** What the HTTP client of the Stellar SDK throws. It has a response only when the server answered. */
const failedRequest = z.object({
  isAxiosError: z.literal(true),
  code: z.string().optional(),
  response: z.object({ status: z.number(), headers: z.instanceof(Headers) }).optional(),
});
const rpcRequest = z.object({ method: z.string() });
const rpcFailure = z.object({ error: z.object({ code: z.number(), message: z.string() }) });

/** The newest ledger that the RPC's answer knows, and for a transaction that was found, the one it is in. */
const rpcAnswer = z.object({
  result: z.object({ latestLedger: z.number(), ledger: z.number().optional() }),
});

/** Tries and the pause between them, about three ledgers in all, for a server to catch up with the others. */
const BEHIND_TRIES = 10;
const BEHIND_PAUSE_MS = 1_500;

/** The RPC's error code when too many simulations wait already. It did nothing with the request. */
const QUEUE_FULL = -32004;

class QueueFull extends Error {
  override readonly name = "QueueFull";
}

/** The connection broke in the middle of an answer. */
class AnswerCut extends Error {
  override readonly name = "AnswerCut";
  constructor() {
    super("The connection to Stellar broke before its answer was complete. Try again.");
  }
}

/** The RPC is several servers, and the one that answered has not seen the last transaction that another one confirmed. */
class ServerBehind extends Error {
  override readonly name = "ServerBehind";
  constructor() {
    super("Stellar's servers do not show the last transaction yet. Try again in a minute.");
  }
}

/** The HTTP client gives an answer that it could not read to its end without any `data`. */
function complete<T extends { data: unknown }>(answer: T): T {
  if (answer.data === undefined) throw new AnswerCut();
  return answer;
}

/** A timeout is not repeated: the server had 30 seconds already. */
function isWorthRepeating(error: unknown): boolean {
  if (error instanceof QueueFull || error instanceof AnswerCut) return true;
  const failed = failedRequest.safeParse(error).data;
  if (!failed) return false;
  if (!failed.response) return failed.code !== "ECONNABORTED";
  return failed.response.status === 429 || failed.response.status >= 500;
}

/** In milliseconds, and never shorter than the seconds that the server asks for. A date in its header is ignored. */
function pauseAfter(attempt: number, error: unknown): number {
  const header = failedRequest.safeParse(error).data?.response?.headers.get("retry-after");
  const wanted = Number(header ?? 0) || 0;
  return Math.max(backoff(attempt, FIRST_PAUSE_MS, LONGEST_PAUSE_MS), wanted * 1000);
}

/** Repeats `request` when its connection broke or the server was busy, so use it only for requests that may arrive twice. */
export async function repeatIfLost<T>(
  request: () => Promise<T>,
  isLost: (error: unknown) => boolean = isWorthRepeating,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request();
    } catch (e) {
      const pause = pauseAfter(attempt, e);
      if (attempt === RETRIES || pause > LONGEST_PAUSE_MS || !isLost(e)) throw e;
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
}

/** Asks again while the servers that answer are behind. */
async function caughtUp<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read();
    } catch (e) {
      if (!(e instanceof ServerBehind) || attempt === BEHIND_TRIES) throw e;
      await new Promise((resolve) => setTimeout(resolve, BEHIND_PAUSE_MS));
    }
  }
}

/** Makes `http` repeat reads whose connection broke, that the server was too busy for, or whose server had not seen the last
confirmed transaction. `sendTransaction` is left out, since the first try may have arrived. */
export function repeatLostReads(http: HttpClient): void {
  const makeRequest = http.makeRequest.bind(http);
  /** The newest ledger that holds a transaction which was looked up. */
  let confirmed = 0;
  http.makeRequest = <T>(request: HttpRequest) => {
    const method = rpcRequest.safeParse(request.data).data?.method;
    const send = async () => {
      const answer = complete(await makeRequest<T>(request));
      const { latestLedger, ledger = 0 } = rpcAnswer.safeParse(answer.data).data?.result ?? {};
      if (method === "getTransaction") confirmed = Math.max(confirmed, ledger);
      else if (latestLedger !== undefined && latestLedger < confirmed) throw new ServerBehind();
      return answer;
    };
    if (method === "sendTransaction") return send();
    return caughtUp(() =>
      repeatIfLost(async () => {
        const answer = await send();
        /** The RPC sends its errors in a successful response; the Stellar SDK would throw this one just the same. */
        const error = rpcFailure.safeParse(answer.data).data?.error;
        if (error?.code === QUEUE_FULL) throw new QueueFull(error.message);
        return answer;
      }),
    );
  };
}
