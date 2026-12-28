import { base64, type PreparedPayment, type Transfer } from "@sealary/sdk";
import { z } from "zod";
import { KEEPER_URL } from "./config";

/** Before it answers, the keeper checks a run on Stellar, one read after another. */
const REQUEST_TIMEOUT_MS = 60_000;
/** Whether it holds a run is in its own database. */
const HOLDS_TIMEOUT_MS = 10_000;

/** The keeper takes a run that it holds already once more, so one whose answer got lost can be sent again. */
const HAND_OVER_TRIES = 3;
const HAND_OVER_PAUSE_MS = 5_000;

/** An error reply, in the format of RFC 9457. */
const problem = z.object({ detail: z.string() });
const heldRun = z.object({ isHeld: z.boolean() });

/** Whether `res` is missing or from a server in front of a keeper that did not answer. */
const hasNoAnswer = (res: Response | null): boolean => !res || [502, 503, 504].includes(res.status);

function keeperUrl(path: string): URL {
  if (!KEEPER_URL) throw new Error("This copy of Sealary has no payment scheduler.");
  return new URL(path, KEEPER_URL.replace(/\/?$/, "/"));
}

/** Sends `body` as JSON; `null` when no answer came. */
const post = (path: string, body: unknown): Promise<Response | null> =>
  fetch(keeperUrl(path), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch(() => null);

/** Why the keeper refused something, in its own words. */
const refusalOf = async (res: Response | null): Promise<string | undefined> =>
  problem.safeParse(await res?.json().catch(() => null)).data?.detail;

/** Throws unless the scheduler answers and has room for `salaries` more salaries of `payroll`, so no money leaves the
private balance for a payday that nobody would send. */
export async function assertKeeperRoom(payroll: string, salaries: number): Promise<void> {
  const url = keeperUrl("runs/room");
  url.search = String(new URLSearchParams({ payroll, salaries: String(salaries) }));
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }).catch(
    () => null,
  );
  if (res?.ok) return;
  const full = res?.status === 429 ? await refusalOf(res) : undefined;
  throw new Error(
    full ??
      "The payment scheduler did not answer, so nothing was scheduled. Try again later, or pay now.",
  );
}

/** Hands a run's prepared payments to the scheduler. They are already approved on chain, so it can only send them as they are. */
export async function schedulePayments(
  payroll: string,
  runId: number,
  payments: PreparedPayment[],
): Promise<void> {
  const body = {
    payroll,
    runId,
    payments: payments.map(({ locks, data }) => ({ locks, data: base64(data) })),
  };
  let res = await post("runs", body);
  for (let tries = 1; tries < HAND_OVER_TRIES && hasNoAnswer(res); tries++) {
    await new Promise((resolve) => setTimeout(resolve, HAND_OVER_PAUSE_MS));
    res = await post("runs", body);
  }
  if (res?.ok) return;
  const refusal = await refusalOf(res);
  const failure = refusal
    ? `The payment scheduler did not take this run, so it does not go out by itself. It said: ${refusal}`
    : "The payment scheduler did not answer, so this run may not go out by itself.";
  throw new Error(
    `${failure} Cancel the run and schedule it again, or pay it here once its payday comes.`,
  );
}

/** Whether the scheduler holds the payments of run `runId`; `null` when it does not answer. */
export async function holdsRun(payroll: string, runId: number): Promise<boolean | null> {
  if (!KEEPER_URL) return null;
  const url = keeperUrl("runs");
  url.search = String(new URLSearchParams({ payroll, runId: String(runId) }));
  const res = await fetch(url, { signal: AbortSignal.timeout(HOLDS_TIMEOUT_MS) }).catch(() => null);
  if (!res?.ok) return null;
  return heldRun.safeParse(await res.json().catch(() => null)).data?.isHeld ?? null;
}

/** Asks the keeper to deliver a transfer from another chain. Without a keeper, the sender delivers it in the app. */
export async function requestDelivery({ domain, hash }: Transfer): Promise<void> {
  if (KEEPER_URL) await post("transfers", { domain, hash });
}
