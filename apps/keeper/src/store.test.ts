import assert from "node:assert/strict";
import { test } from "node:test";

import { Store, type ScheduledRun } from "./store";

const NOW = 1_800_000_000;
const DAY = 86_400;
const run = (changes: Partial<ScheduledRun> = {}): ScheduledRun => ({
  payroll: "one",
  runId: 0,
  dueAt: NOW + 5 * DAY,
  escrow: "money",
  payments: [
    { locks: ["a", "b"], data: Uint8Array.of(1) },
    { locks: ["c"], data: Uint8Array.of(2) },
  ],
  ...changes,
});

test("a run is paid with the payments it was handed in with", () => {
  const store = new Store(":memory:");
  store.save(run(), NOW);
  assert(store.isWaiting(run()));
  assert(!store.isWaiting(run({ escrow: "other" })));
  assert.deepEqual(store.due(NOW), []);
  assert.deepEqual(store.due(NOW + 5 * DAY), [
    { payroll: "one", runId: 0, escrow: "money", attempts: 0 },
  ]);
  const payments = store.payments("one", 0);
  assert.deepEqual(
    payments.map(({ locks, data }) => [locks, ...data]),
    [
      [["a", "b"], 1],
      [["c"], 2],
    ],
  );
});

test("a run that lost its money makes room, once a second look says so too", () => {
  const store = new Store(":memory:");
  store.save(run(), NOW);
  const load = { company: 0, everyone: 3, waiting: 3 };
  assert.deepEqual(store.load("two", NOW), load);
  store.noteFunding(run(), false, NOW);
  assert.deepEqual(store.load("two", NOW), load);
  store.noteFunding(run(), true, NOW);
  store.noteFunding(run(), false, NOW);
  assert.deepEqual(store.load("two", NOW), load);
  store.noteFunding(run(), false, NOW);
  assert.deepEqual(store.load("two", NOW), { company: 0, everyone: 0, waiting: 0 });
  assert.deepEqual(store.upcoming(NOW), []);
  assert.deepEqual(store.due(NOW + 5 * DAY), []);
});

test("a run that is being paid is not forgotten, although its money changes", () => {
  const store = new Store(":memory:");
  store.save(run(), NOW);
  const payday = NOW + 5 * DAY;
  store.noteFunding(run(), false, payday);
  store.noteFunding(run(), false, payday);
  assert.equal(store.due(payday).length, 1);
});

test("the next run of a company replaces the one that waits, and one that was due still counts", () => {
  const store = new Store(":memory:");
  store.save(run(), NOW);
  store.save(run({ runId: 1 }), NOW);
  assert.equal(store.load("two", NOW).everyone, 3);
  store.save(run({ runId: 2, dueAt: NOW - 1 }), NOW);
  store.save(run({ runId: 3 }), NOW);
  assert.equal(store.load("two", NOW).everyone, 6);
  assert.deepEqual(
    store.upcoming(NOW).map(({ runId }) => runId),
    [3],
  );
});

test("a transfer waits once, and keeps count of its failures", () => {
  const store = new Store(":memory:");
  const transfer = { domain: 6, hash: "0xaa" };
  assert(store.addTransfer(transfer, NOW));
  assert(store.addTransfer(transfer, NOW + 60));
  const waiting = { ...transfer, addedAt: NOW, failures: 0 };
  assert.deepEqual(store.dueTransfers(NOW, 20), [waiting]);
  store.postponeTransfer({ ...waiting, failures: 1 }, NOW + 300);
  assert.deepEqual(store.dueTransfers(NOW, 20), []);
  assert.deepEqual(store.dueTransfers(NOW + 300, 20), [{ ...waiting, failures: 1 }]);
  store.removeTransfer(transfer);
  assert.deepEqual(store.dueTransfers(NOW + 300, 20), []);
});
