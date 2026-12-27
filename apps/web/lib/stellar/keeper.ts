import { base64, type PreparedPayment, type Transfer } from "@sealary/sdk";
import { z } from "zod";
import { KEEPER_URL } from "./config";

/** Before it answers, the keeper checks a run on Stellar, one read after another. */
const REQUEST_TIMEOUT_MS = 60_000;

/** An error reply, in the format of RFC 9457. */
const problem = z.object({ detail: z.string() });

function keeperUrl(path: string): URL {
  if (!KEEPER_URL) throw new Error("This copy of Sealary has no payment scheduler.");
  return new URL(path, KEEPER_URL.replace(/\/?$/, "/"));
}

/** Sends `body` as JSON and returns whether the keeper took it. */
async function post(path: string, body: unknown): Promise<boolean> {
  const res = await fetch(keeperUrl(path), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch(() => null);
  return res?.ok ?? false;
}

/** Throws unless the scheduler answers and has room for `salaries` more salaries of `payroll`, so no money leaves the
private balance for a payday that nobody would send. */
export async function assertKeeperRoom(payroll: string, salaries: number): Promise<void> {
  const url = keeperUrl("runs/room");
  url.search = String(new URLSearchParams({ payroll, salaries: String(salaries) }));
  const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }).catch(
    () => null,
  );
  if (res?.ok) return;
  const full =
    res?.status === 429
      ? problem.safeParse(await res.json().catch(() => null)).data?.detail
      : undefined;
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
  if (!(await post("runs", body)))
    throw new Error(
      "The payment scheduler did not take the payments of this run, so they do not go out by themselves. Pay them from the run once its payday comes, or cancel the run.",
    );
}

/** Asks the keeper to deliver a transfer from another chain. Without a keeper, the sender delivers it in the app. */
export async function requestDelivery({ domain, hash }: Transfer): Promise<void> {
  if (KEEPER_URL) await post("transfers", { domain, hash });
}
