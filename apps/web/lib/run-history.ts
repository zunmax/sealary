import type { HistoryEntry } from "./wallet-history";

/** A payroll run as one entry. Its `amount` is all the cUSDC that it took: the salaries, the fee and what is `left`. */
export type PayrollRun = HistoryEntry & {
  /** In the order they were paid. */
  salaries: HistoryEntry[];
  /** Sealary's fee for those salaries, in stroops. */
  fee: bigint;
  /** Still set aside for salaries that are not paid yet, in stroops. */
  left: bigint;
  /** What came back when the run was cancelled; not part of `amount`. */
  returned: HistoryEntry | null;
};

/** `escrow` set the run's total aside, before anyone was paid from it. */
const startRun = (escrow: HistoryEntry, id: number): PayrollRun => ({
  ...escrow,
  title: `Payroll run ${id + 1}`,
  salaries: [],
  fee: 0n,
  left: escrow.amount,
  returned: null,
});

/** Adds `entry` to `run`, or returns false when it does not belong to a run. */
function addPart(run: PayrollRun, entry: HistoryEntry): boolean {
  switch (entry.kind) {
    case "payroll":
      run.salaries.push(entry);
      run.left -= entry.amount;
      if (entry.isByAgent) run.isByAgent = true;
      return true;
    case "payroll_fee":
      run.fee += entry.amount;
      run.left -= entry.amount;
      return true;
    case "returned":
      run.returned = entry;
      run.left -= entry.amount;
      run.amount -= entry.amount;
      if (run.amount === 0n) run.sign = "";
      return true;
    default:
      return false;
  }
}

function describeProgress({ salaries, left, returned }: PayrollRun): string {
  const paid = salaries.length === 1 ? "1 employee" : `${salaries.length} employees`;
  if (returned)
    return salaries.length > 0 ? `${paid}, then cancelled` : "Cancelled before anyone was paid";
  if (left > 0n) return salaries.length > 0 ? `${paid} paid so far` : "Nobody is paid yet";
  return paid;
}

/** `entries`, newest first, with everything that belongs to one payroll run in one entry, at the time the run was opened.
Opening a run always sets its total aside once, so run ids count those entries, and what is paid belongs to the newest. */
export function groupRuns(entries: HistoryEntry[]): (HistoryEntry | PayrollRun)[] {
  const oldestFirst = [...entries].reverse();
  const runs = oldestFirst.filter(({ kind }) => kind === "escrow").map(startRun);
  const lines: (HistoryEntry | PayrollRun)[] = [];
  let opened = 0;
  for (const entry of oldestFirst) {
    const started = entry.kind === "escrow" ? runs[opened++] : undefined;
    if (started) {
      lines.push(started);
      continue;
    }
    const run = runs[opened - 1];
    if (!run || !addPart(run, entry)) lines.push(entry);
  }
  for (const run of runs) run.detail = describeProgress(run);
  return lines.reverse();
}
