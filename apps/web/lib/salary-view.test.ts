import assert from "node:assert/strict";
import { test } from "node:test";
import type { Activity, Salary } from "@sealary/sdk";
import { salariesOutside, suggestedSalaries, withPayers } from "./salary-view";

const ACCOUNT = "account";

const salary = (index: number, amount: bigint, added: Salary["added"] = null): Salary => ({
  company: `company ${index}`,
  index,
  amount,
  sealed: "",
  readingKey: "",
  id: `salary ${index}`,
  txHash: `paid ${index}`,
  paidAt: index,
  added,
});

const entry = (txHash: string, amount: bigint, kind: Activity["kind"] = "salary"): Activity => ({
  id: txHash,
  event: txHash,
  kind,
  ledger: 1,
  txHash,
  at: 1,
  amount,
  counterparty: null,
});

const indexes = (salaries: Salary[]) => salaries.map(({ index }) => index);

test("only a few salaries are suggested at once, and none from a company that never paid before", () => {
  const added = { account: ACCOUNT, txHash: "a" };
  const from = (company: string, index: number, was: Salary["added"] = null) => ({
    ...salary(index, 1n, was),
    company,
  });
  const tiny = Array.from({ length: 17 }, (_, i) => from("stranger", i));
  assert.deepEqual(indexes(suggestedSalaries(tiny, tiny)), [0, 1, 2]);
  const known = [from("employer", 20, added)];
  assert.deepEqual(suggestedSalaries([...known, ...tiny], tiny), []);
  const next = from("employer", 21);
  assert.deepEqual(indexes(suggestedSalaries([...known, ...tiny, next], [...tiny, next])), [21]);
  assert.deepEqual(suggestedSalaries([...tiny, next], [...tiny, next]), []);
});

test("a salary waits until the history of the balance has it", () => {
  const added = { account: ACCOUNT, txHash: "a" };
  assert.deepEqual(indexes(salariesOutside([salary(1, 5n, added)], [], ACCOUNT)), [1]);
  assert.deepEqual(salariesOutside([salary(1, 5n, added)], [entry("a", 5n)], ACCOUNT), []);
});

test("a history that is newer than the list of salaries counts none of them twice", () => {
  const salaries = [salary(1, 5n), salary(2, 7n), salary(3, 5n)];
  assert.deepEqual(indexes(salariesOutside(salaries, [entry("a", 5n)], ACCOUNT)), [2, 3]);
  const received = [entry("b", 7n, "received")];
  assert.deepEqual(indexes(salariesOutside(salaries, received, ACCOUNT)), [1, 2, 3]);
});

test("a salary that went into another account is not waiting", () => {
  const added = { account: "another", txHash: "a" };
  assert.deepEqual(salariesOutside([salary(1, 5n, added)], [], ACCOUNT), []);
});

test("an added salary names the company that paid it", () => {
  const added = { account: ACCOUNT, txHash: "a" };
  const activity = [entry("a", 5n), entry("b", 1n), entry("c", 5n, "sent")];
  assert.deepEqual(
    withPayers(activity, [salary(1, 5n, added)]).map((a) => a.counterparty),
    ["company 1", null, null],
  );
});
