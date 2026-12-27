import type { Activity, ActivityKind } from "@sealary/sdk";
import { nowSeconds } from "./calendar";
import { addressLabel, fromStroops } from "./format";

/** How each kind changes the private total (spendable plus incoming). */
const SIGN: Record<ActivityKind, 1 | -1 | 0> = {
  deposit: 1,
  received: 1,
  salary: 1,
  returned: 1,
  salary_returned: 1,
  withdraw: -1,
  sent: -1,
  escrow: -1,
  merge: 0,
  payroll: 0,
  payroll_fee: 0,
  relay_fee: -1,
  budget: -1,
  budget_returned: 1,
  agent_payment: 0,
};

export const signedAmount = (a: Activity): bigint => BigInt(SIGN[a.kind]) * a.amount;

/** Whether it was paid with money set aside earlier, which leaves the account without changing its balance again. */
export const isPaidFromAside = ({ kind }: Activity): boolean =>
  kind === "payroll" || kind === "payroll_fee" || kind === "agent_payment";

/** A one-line description of an entry; `names` maps addresses to labels the user knows. */
export function describeActivity(a: Activity, names: Record<string, string> = {}): string {
  const who = addressLabel(a.counterparty, names);
  switch (a.kind) {
    case "deposit":
      return "USDC converted to cUSDC";
    case "withdraw":
      return who ? `Withdrawn to ${who}` : "cUSDC converted to USDC";
    case "received":
      return `From ${who}`;
    case "salary":
      return who ? `Salary from ${who}` : "Salary";
    case "sent":
      return `To ${who}`;
    case "merge":
      return "Made incoming funds spendable";
    case "escrow":
      return "Total of a payroll run";
    case "returned":
      return "Returned from a payroll run";
    case "payroll":
      return `Salary to ${who}`;
    case "payroll_fee":
      return "Sealary's fee for salaries";
    case "salary_returned":
      return `Took back the salary of ${who}`;
    case "relay_fee":
      return "Relayer fee";
    case "budget":
      return "Set aside for an AI agent's budget";
    case "budget_returned":
      return "Returned from an AI agent's budget";
    case "agent_payment":
      return `AI agent paid ${who}`;
  }
}

/** What agents paid out of the budget contract `contract`, oldest first, so the payment at `n` has the contract's receipt
`n`. Only one budget is in force at a time, so each payment belongs to the one set last before it. */
export function budgetPayments(activity: Activity[], contract: string): Activity[] {
  let current: string | null = null;
  return activity.filter((a) => {
    if (a.kind === "budget") current = a.counterparty;
    return a.kind === "agent_payment" && current === contract;
  });
}

/** How many salaries each run paid and their total, by run id, from the employer's own activity, oldest first. Opening a
run always sends its total to the contract once, so the payments after the first such entry are run 0's, those after the
second run 1's, and so on. */
export function runTotals(activity: Activity[]): { salaries: number; total: bigint }[] {
  const runs: { salaries: number; total: bigint }[] = [];
  for (const { kind, amount } of activity) {
    const current = runs.at(-1);
    if (kind === "escrow") runs.push({ salaries: 0, total: 0n });
    else if (kind === "payroll" && current) {
      current.salaries += 1;
      current.total += amount;
    }
  }
  return runs;
}

const day = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString().slice(0, 10);

const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

/** The sum of `kinds` per UTC month, from the first such entry to this month; empty when there are none. */
export function monthlyTotals(
  entries: Activity[],
  kinds: ActivityKind[],
): { label: string; value: number }[] {
  const sums = new Map<string, bigint>();
  for (const { kind, at, amount } of entries) {
    if (!kinds.includes(kind) || at === null) continue;
    const month = day(at).slice(0, 7);
    sums.set(month, (sums.get(month) ?? 0n) + amount);
  }
  const [firstMonth] = sums.keys();
  if (!firstMonth) return [];
  const out: { label: string; value: number }[] = [];
  const first = new Date(`${firstMonth}-01T00:00:00Z`);
  const now = new Date();
  for (
    let d = first;
    d <= now;
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
  ) {
    const month = d.toISOString().slice(0, 7);
    out.push({ label: monthLabel.format(d), value: fromStroops(sums.get(month) ?? 0n) });
  }
  return out;
}

/** The private total at the end of each UTC day, from the first entry to today. */
export function balanceSeries(entries: Activity[]): { date: string; balance: number }[] {
  if (entries.length === 0) return [];
  /** Entries without a time count on the day of the entry before them, or of the first one that has a time. */
  const first = entries.find((a) => a.at !== null)?.at ?? nowSeconds();
  let at = first;
  const deltas = new Map<string, bigint>();
  for (const a of entries) {
    at = a.at ?? at;
    deltas.set(day(at), (deltas.get(day(at)) ?? 0n) + signedAmount(a));
  }
  const out: { date: string; balance: number }[] = [];
  let running = 0n;
  const start = Date.parse(`${day(first)}T00:00:00Z`);
  for (let t = start; t <= Date.now(); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    running += deltas.get(date) ?? 0n;
    out.push({ date, balance: fromStroops(running) });
  }
  return out;
}
