import {
  DEPLOYMENT,
  SALARIES_PER_TRANSACTION,
  keyHandOver,
  salaryFees,
  type Activity,
  type NewRun,
  type PayProgress,
  type Payment,
  type Run,
  type RunPayment,
} from "@sealary/sdk";
import { nowSeconds } from "./calendar";
import type { Company, ReadyCompany, UnpaidRun } from "./stellar/company";
import { loadJoined } from "./stellar/joined-store";
import { handOverKeys } from "./stellar/key-hand-over";
import { assertKeeperRoom, schedulePayments } from "./stellar/keeper";
import { prover, salariesProver } from "./stellar/provers";
import type { ReadySession } from "./stellar/session";
import { whilePaying } from "./use-paying-run";

/** The unlocked wallet and its company, as the actions on them need both. */
export type App = { session: ReadySession; company: ReadyCompany };
export type Progress = (step: string) => void;

const DAY_SECONDS = 86_400;
/** How long a run can still be paid after it starts, in case a payment fails and has to be sent again. */
const WINDOW_SECONDS = 7 * DAY_SECONDS;
/** The last payday, in days from today. The payroll contract takes a window that ends within 170 days. */
export const MAX_PAYDAY_DAYS = 162;
/** How long after the payday the scheduler has the run to itself; paying by hand at the same time would make both fail. */
const SCHEDULER_SECONDS = 600;
/** A run can be cancelled until this long before its payday, so the cancellation lands before the first payment. */
const CANCEL_MARGIN_SECONDS = 120;

/** From when until when a run can be paid, in Unix seconds. */
type RunWindow = Pick<NewRun, "opensAt" | "closesAt">;

/** The window of a run that pays itself on `payday` at `time` ("HH:MM"), both in the reader's time zone. */
export function paydayWindow(payday: string, time: string): RunWindow {
  const now = nowSeconds();
  const opensAt = Math.floor(Date.parse(`${payday}T${time}`) / 1000);
  const isInReach = opensAt >= now && opensAt < now + (MAX_PAYDAY_DAYS + 1) * DAY_SECONDS;
  if (!isInReach)
    throw new Error(`Choose a payday and time from now to ${MAX_PAYDAY_DAYS} days ahead.`);
  return { opensAt, closesAt: opensAt + WINDOW_SECONDS };
}

/** Whether the scheduler has the run to itself, which ends ten minutes after the payday. While it does not answer, it counts
as holding the run. */
export const isWithScheduler = (
  { isScheduled, isHeld, opensAt }: UnpaidRun,
  now: number,
): boolean => isScheduled && isHeld !== false && now < opensAt + SCHEDULER_SECONDS;

/** Whether the scheduler is paying `run` or about to, so that nobody else can pay or cancel it. */
export const isSchedulerPaying = (run: UnpaidRun, now: number): boolean =>
  isWithScheduler(run, now) && now > run.opensAt - CANCEL_MARGIN_SECONDS;

/** Whom the runs since the last complete one paid before they were cancelled, so that the next run can leave them out.
`runs` is newest first. `null` while `activity` does not show all of these payments yet. */
export function paidBeforeCancelling(
  runs: Run[],
  activity: Activity[],
): ReadonlySet<string> | null {
  /** By run id, as in `runTotals`. */
  const paidBy: string[][] = [];
  for (const { kind, counterparty } of activity) {
    if (kind === "escrow") paidBy.push([]);
    else if (kind === "payroll" && counterparty) paidBy.at(-1)?.push(counterparty);
  }
  const people = new Set<string>();
  for (const { id, paid, payeeCount } of runs) {
    if (paid === payeeCount) break;
    const paidInRun = paidBy[id] ?? [];
    if (paidInRun.length < paid) return null;
    for (const person of paidInRun) people.add(person);
  }
  return people;
}

/** Sealary's fee for `salaries` salaries, in stroops of USDC. It is taken as each of them is paid. */
export const feesFor = (salaries: number): bigint => salaryFees(DEPLOYMENT, salaries);

/** What `payments` take from the private balance, fees included. */
export const paymentsCost = (payments: Pick<Payment, "amount">[]): bigint =>
  payments.reduce((sum, { amount }) => sum + amount, feesFor(payments.length));

/** What paying everyone their salary takes from the private balance, fees included. */
export const payrollCost = ({ roster, person }: Company): bigint =>
  paymentsCost(roster.map((id) => ({ amount: person(id).salary })));

const payTransactions = (salaries: number) => Math.ceil(salaries / SALARIES_PER_TRANSACTION);

/** Makes sure the gas balance covers a new run, for which the connected wallet may have to approve once. */
async function prepareRun(company: Company, salaries: number, progress: Progress): Promise<void> {
  progress("Checking the gas balance");
  /** The scheduler pays for a scheduled run's payments, but opening one stores more for each person. */
  await company.prepareFees(1 + payTransactions(salaries), { salaries });
}

/** Hands over the keys of everyone in `payments` before they are paid, so that nobody needs the company afterwards. When the
relayer does not answer, paying goes on, and the keys go out as soon as it does while the company has Sealary open. */
async function withKeys(
  { history, secrets, readJoined }: ReadySession,
  payments: Payment[],
  progress: Progress,
): Promise<RunPayment[]> {
  progress("Handing over the keys");
  const people = payments.map(({ employee }) => employee);
  const newest = await readJoined().catch(() => null);
  if (newest?.missing === 0) {
    const states = await handOverKeys({ history, secrets, people, joined: newest });
    const hasKey = ({ employee }: Payment) =>
      states.get(employee) === "passed" || states.get(employee) === "sent";
    return payments.map((payment) => ({ ...payment, hasKey: hasKey(payment) }));
  }
  /** Someone missing from the list would be paid with a key that the relayer can read, so an older list counts only when it
  names everyone. */
  const { passed } = await keyHandOver(history, secrets, people, await loadJoined());
  if (!people.every((person) => passed.has(person)))
    throw new Error(
      "The list of who signed in could not be read completely, so nobody was paid. Try again in a moment.",
    );
  return payments.map((payment) => ({ ...payment, hasKey: true }));
}

const runProvers = async () => ({
  setSpender: await prover("set_spender"),
  salaries: await salariesProver(),
});

/** Which of `total` salaries one transaction pays, as in "1 to 25 of 60". */
const groupText = (from: number, to: number, total: number): string =>
  to - from === 1 ? `${to} of ${total}` : `${from + 1} to ${to} of ${total}`;

/** Names the salaries on their way in `progress`, and passes how far the run is on to `onPaid`. */
const reportPaid =
  (progress: Progress, onPaid?: (paid: PayProgress) => void) =>
  (paid: PayProgress): void => {
    const { payments, from, to } = paid;
    onPaid?.(paid);
    if (from < payments.length) progress(`Paying ${groupText(from, to, payments.length)}`);
  };

/** Pays `payments` now, in a run that closes with its last payment, and returns its id. When a payment fails, the run stays
open for {@link payRest} and {@link cancelRun}. */
export async function payNow(
  { session, company }: App,
  payments: Payment[],
  progress: Progress,
  onPaid?: (paid: PayProgress) => void,
): Promise<number> {
  const { client, actor, secrets, engine } = session;
  await prepareRun(company, payments.length, progress);
  const withKey = await withKeys(session, payments, progress);
  progress("Preparing the payments");
  const provers = await runProvers();
  /** The contract compares the window with the time of the ledger, which this computer's clock can be ahead of. */
  const { closeTime } = await client.server.getLatestLedger();
  const opensAt = Number(closeTime);
  const run = {
    payments: withKey,
    opensAt,
    closesAt: opensAt + WINDOW_SECONDS,
    directoryHash: company.directoryHash,
    runId: company.runs.length,
  };
  const report = reportPaid(progress, onPaid);
  return whilePaying(company.refresh, () =>
    company.payroll.payNow(actor, secrets, engine, run, provers, report),
  );
}

/** Proves `payments` now and hands them to the scheduler, which sends them once `window` starts. Returns the run's id. */
export async function scheduleRun(
  { session, company }: App,
  window: RunWindow,
  payments: Payment[],
  progress: Progress,
): Promise<number> {
  const { actor, secrets, engine } = session;
  const total = payments.length;
  progress("Checking the scheduler");
  await assertKeeperRoom(company.id, total);
  await prepareRun(company, total, progress);
  const run = {
    ...window,
    payments: await withKeys(session, payments, progress),
    directoryHash: company.directoryHash,
    runId: company.runs.length,
  };
  progress("Preparing the payments");
  const provers = await runProvers();
  const report = (done: number) =>
    progress(
      done < total
        ? `Preparing ${groupText(done, Math.min(done + SALARIES_PER_TRANSACTION, total), total)}`
        : "Saving the run",
    );
  return whilePaying(company.refresh, async () => {
    const { payroll, id } = company;
    const scheduled = await payroll.scheduleRun(actor, secrets, engine, run, provers, report);
    progress("Scheduling the payments");
    await schedulePayments(id, scheduled.runId, scheduled.prepared);
    return scheduled.runId;
  });
}

/** Pays everyone the open run `runId` still owes. */
export async function payRest(
  { session, company }: App,
  runId: number,
  progress: Progress,
  onPaid?: (paid: PayProgress) => void,
): Promise<void> {
  const { actor, secrets } = session;
  progress("Checking who is paid");
  /** Read now, because the scheduler can have paid someone since the run was last read. */
  const payees = await company.payroll.payees(runId);
  if (!payees) throw new Error("This run is closed already, so nobody was paid again.");
  const payments = company.openPayees;
  const locks = await company.payroll.salaryLocks(secrets, runId, payments);
  const lockOf = ({ employee }: Payment) => locks.get(employee) ?? "";
  const unpaid = new Set(payees.filter(({ isPaid }) => !isPaid).map(({ lock }) => lock));
  const due = payments.filter((payment) => unpaid.has(lockOf(payment)));
  /** Exactly what the unpaid salaries take was set aside, so another sum means that these are not the amounts of this run. */
  const isThisRun =
    due.length === unpaid.size && paymentsCost(due) === (await company.payroll.escrow(secrets));
  if (!isThisRun) throw new Error("This run changed in the meantime. Try again in a moment.");
  const paid = payments.filter((payment) => !unpaid.has(lockOf(payment)));
  progress("Checking the gas balance");
  await company.prepareFees(payTransactions(due.length), { salaries: due.length });
  progress("Preparing the payments");
  const report = reportPaid(progress, onPaid);
  const salaries = await salariesProver();
  await whilePaying(company.refresh, () =>
    company.payroll.pay(actor, secrets, runId, due, salaries, ({ payments, from, to }) =>
      report({
        runId,
        payments: [...paid, ...payments],
        from: paid.length + from,
        to: paid.length + to,
      }),
    ),
  );
}

/** Cancels what `run` has not paid yet, which returns that money to the private balance. */
export async function cancelRun(
  { session, company }: App,
  run: UnpaidRun,
  progress: Progress,
): Promise<void> {
  const { actor, secrets } = session;
  if (isSchedulerPaying(run, nowSeconds()))
    throw new Error(
      "The scheduled payments are going out now, so this run cannot be cancelled. If somebody is still unpaid in ten minutes, try again.",
    );
  progress("Checking the gas balance");
  await company.prepareFees(1);
  progress("Cancelling the run");
  await company.payroll.cancelRun(actor, secrets, run.id);
}
