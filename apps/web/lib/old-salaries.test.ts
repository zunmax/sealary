import assert from "node:assert/strict";
import { test } from "node:test";
import { SealaryClient, type Activity, type History } from "@sealary/sdk";
import type { KeyState } from "./key-state";
import { oldSalaries, oldestEqual } from "./old-salaries";

const history = { client: new SealaryClient() } as History;
const YEAR = history.client.deployment.takeBackAfter;
const PAID_AT = 1_700_000_000;

const entry = (id: string, person: string, more: Partial<Activity> = {}): Activity => ({
  id,
  event: id,
  kind: "payroll",
  ledger: 1,
  txHash: id,
  at: PAID_AT,
  amount: 5n,
  counterparty: person,
  ...more,
});

const idsAt = (activity: Activity[], now: number, joined: string[] = []) =>
  oldSalaries(
    history,
    activity,
    (person) => (joined.includes(person) ? "passed" : "notJoined"),
    now,
  ).map(({ id }) => id);

test("a salary can be taken back after a year, and only from someone who never signed in", () => {
  const activity = [entry("a", "Maya"), entry("b", "Omar")];
  assert.deepEqual(idsAt(activity, PAID_AT + YEAR - 1), []);
  assert.deepEqual(idsAt(activity, PAID_AT + YEAR), ["a", "b"]);
  assert.deepEqual(idsAt(activity, PAID_AT + YEAR, ["Maya"]), ["b"]);
});

test("a salary that was taken back is not offered again, and an equal later one is", () => {
  const activity = [
    entry("a", "Maya"),
    entry("b", "Maya", { at: PAID_AT + 100 }),
    entry("c", "Maya", { kind: "salary_returned", at: PAID_AT + YEAR }),
  ];
  assert.deepEqual(idsAt(activity, PAID_AT + YEAR + 100), ["b"]);
});

test("of equal salaries the oldest is taken back first", () => {
  const older = entry("a", "Maya");
  const newer = entry("b", "Maya", { at: PAID_AT + 100 });
  assert.equal(oldestEqual([older, newer], newer), older);
  const other = entry("c", "Maya", { amount: 6n });
  assert.equal(oldestEqual([older, other], other), other);
});

test("only people who are known not to have signed in are offered", () => {
  const offeredFor = (state: KeyState | undefined) =>
    oldSalaries(history, [entry("a", "Maya")], () => state, PAID_AT + YEAR).length;
  for (const state of [undefined, "due", "passed"] as const) assert.equal(offeredFor(state), 0);
  for (const state of ["notJoined", "left"] as const) assert.equal(offeredFor(state), 1);
});
