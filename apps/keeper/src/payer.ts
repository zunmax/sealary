import { PayrollClient, type Actor, type SealaryClient } from "@sealary/sdk";
import { reasonOf } from "service-kit/reason";

import { nowSeconds } from "./clock";
import { RETRY_SECONDS } from "./config";
import type { DueRun, Store } from "./store";

/** A run is tried until its window closes, since the network can be down for longer than an hour. After the first hour the
tries are an hour apart, so runs that can never be paid do not hold up the others. */
const QUICK_RETRIES = 12;
const SLOW_RETRY_SECONDS = 3600;

/** Submits what is still unpaid in `run`, one payment at each turn, reading from the chain who is paid already. Returns
whether anyone in it was paid: nobody was when it was cancelled or lost its money first, or its window is over. */
async function* payRun(
  client: SealaryClient,
  actor: Actor,
  store: Store,
  { payroll: id, runId, escrow, attempts }: DueRun,
): AsyncGenerator<void, boolean> {
  const payroll = new PayrollClient(client, id);
  const payees = await payroll.payees(runId);
  const { closesAt, paid: paidBefore } = await payroll.run(runId);
  if (!payees || nowSeconds() > closesAt) return paidBefore > 0;
  if (paidBefore === 0 && (await payroll.escrowCommitment()) !== escrow) {
    /** One read can come from a node that lags behind, so the second try decides. */
    if (attempts === 0) throw new Error("The company took its money back.");
    return false;
  }
  const paid = new Set(payees.filter((p) => p.isPaid).map((p) => p.lock));
  for (const payment of store.payments(id, runId)) {
    /** A payment pays all of its salaries or none. */
    if (payment.locks.some((lock) => paid.has(lock))) continue;
    await payroll.payScheduled(actor, runId, payment);
    yield;
  }
  return true;
}

/** Forgets runs whose money the company took back before their payday, for example by cancelling them. Until then nobody
can pay a part of a run, so any change of its escrow means that. */
export async function forgetUnfundedRuns(client: SealaryClient, store: Store): Promise<void> {
  for (const run of store.upcoming(nowSeconds())) {
    const escrow = await new PayrollClient(client, run.payroll).escrowCommitment();
    store.noteFunding(run, escrow === run.escrow, nowSeconds());
  }
}

/** Pays every run whose window has opened. One account pays all the fees, so the runs take turns with one payment each, and
one that becomes due in the meantime joins them. */
export async function payDueRuns(client: SealaryClient, actor: Actor, store: Store): Promise<void> {
  const started = new Map<string, { run: DueRun; payments: AsyncGenerator<void, boolean> }>();
  for (;;) {
    for (const run of store.due(nowSeconds())) {
      const name = `run ${run.runId} of ${run.payroll}`;
      if (!started.has(name))
        started.set(name, { run, payments: payRun(client, actor, store, run) });
    }
    if (started.size === 0) return;
    for (const [name, { run, payments }] of started) {
      try {
        const { done, value: wasPaid } = await payments.next();
        if (!done) continue;
        store.remove(run, wasPaid);
        console.log(
          `keeper: ${name} ${wasPaid ? "is paid" : "was dropped, because it was not paid"}`,
        );
      } catch (e) {
        const pause = run.attempts < QUICK_RETRIES ? RETRY_SECONDS : SLOW_RETRY_SECONDS;
        store.postpone(run.payroll, run.runId, nowSeconds() + pause);
        console.error(`keeper: ${name} failed, trying again in ${pause} seconds: ${reasonOf(e)}`);
      }
      started.delete(name);
    }
  }
}
