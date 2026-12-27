import assert from "node:assert/strict";
import { test } from "node:test";
import { groupRuns, type PayrollRun } from "./run-history";
import type { HistoryEntry, HistoryKind } from "./wallet-history";

const USDC = 10_000_000n;
const FEE = USDC / 5n;

let made = 0;
/** One history entry; `more` sets what a test is about. */
const entry = (
  kind: HistoryKind,
  amount: bigint,
  more: Partial<HistoryEntry> = {},
): HistoryEntry => ({
  id: `${kind} ${++made}`,
  kind,
  wallet: "account",
  direction: "out",
  title: kind,
  at: made,
  amount,
  sign: kind === "escrow" ? "−" : "",
  unit: "cUSDC",
  hash: `hash ${made}`,
  explorer: { name: "Explorer", url: "https://explorer.test" },
  ...more,
});

/** Groups entries given oldest first, and returns the lines newest first with their runs. */
function group(...oldestFirst: HistoryEntry[]) {
  const lines = groupRuns(oldestFirst.reverse());
  return { lines, runs: lines.filter((line): line is PayrollRun => "salaries" in line) };
}

test("a run is one line whose parts add up to its amount", () => {
  const { lines, runs } = group(
    entry("deposit", 100n * USDC, { sign: "+" }),
    entry("escrow", 3n * USDC + 2n * FEE),
    entry("payroll", USDC, { person: "Maya" }),
    entry("payroll", 2n * USDC, { person: "Omar" }),
    entry("payroll_fee", 2n * FEE),
    entry("sent", USDC),
  );
  assert.deepEqual(
    lines.map(({ title }) => title),
    ["sent", "Payroll run 1", "deposit"],
  );
  const [run] = runs;
  assert(run);
  assert.equal(run.amount, 3n * USDC + 2n * FEE);
  assert.equal(run.fee, 2n * FEE);
  assert.equal(run.left, 0n);
  assert.equal(run.detail, "2 employees");
  assert.deepEqual(
    run.salaries.map(({ person }) => person),
    ["Maya", "Omar"],
  );
});

test("salaries belong to the run opened last before them", () => {
  const { runs } = group(
    entry("escrow", USDC + FEE),
    entry("payroll", USDC),
    entry("payroll_fee", FEE),
    entry("escrow", 2n * USDC + FEE),
    entry("budget", 5n * USDC),
    entry("payroll", 2n * USDC),
    entry("payroll_fee", FEE),
  );
  assert.deepEqual(
    runs.map(({ title, salaries }) => [title, salaries[0]?.amount]),
    [
      ["Payroll run 2", 2n * USDC],
      ["Payroll run 1", USDC],
    ],
  );
});

test("a run that is not finished shows what is left", () => {
  const { runs } = group(
    entry("escrow", 2n * USDC + 2n * FEE),
    entry("payroll", USDC),
    entry("payroll_fee", FEE),
  );
  assert.equal(runs[0]?.left, USDC + FEE);
  assert.equal(runs[0]?.detail, "1 employee paid so far");
  assert.equal(group(entry("escrow", USDC)).runs[0]?.detail, "Nobody is paid yet");
});

test("what a cancelled run returned is not part of its amount", () => {
  const partly = group(
    entry("escrow", 2n * USDC + 2n * FEE),
    entry("payroll", USDC),
    entry("payroll_fee", FEE),
    entry("returned", USDC + FEE, { sign: "+", direction: "in" }),
  ).runs[0];
  assert.equal(partly?.amount, USDC + FEE);
  assert.equal(partly?.left, 0n);
  assert.equal(partly?.detail, "1 employee, then cancelled");

  const never = group(entry("escrow", USDC), entry("returned", USDC)).runs[0];
  assert.equal(never?.amount, 0n);
  assert.equal(never?.sign, "");
  assert.equal(never?.detail, "Cancelled before anyone was paid");
});

test("a salary that was taken back is a line of its own", () => {
  const { lines, runs } = group(
    entry("escrow", USDC),
    entry("payroll", USDC),
    entry("salary_returned", USDC, { sign: "+", direction: "in" }),
  );
  assert.deepEqual(
    lines.map(({ title }) => title),
    ["salary_returned", "Payroll run 1"],
  );
  assert.equal(runs[0]?.amount, USDC);
});

test("a run with a salary that an agent paid is marked", () => {
  const paidBy = (isByAgent: boolean) =>
    group(entry("escrow", USDC), entry("payroll", USDC, { isByAgent })).runs[0]?.isByAgent;
  assert.equal(paidBy(true), true);
  assert.notEqual(paidBy(false), true);
});

test("a list without a run stays as it is", () => {
  const entries = [entry("gas", USDC), entry("payroll_fee", FEE), entry("sent", 1n)];
  assert.deepEqual(groupRuns(entries), entries);
});
