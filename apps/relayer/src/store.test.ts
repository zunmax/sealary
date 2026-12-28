import assert from "node:assert/strict";
import { test } from "node:test";
import { LOG_START } from "@sealary/sdk";

import { Store, type LogNews } from "./store";

const DAY = 86_400;
const NOW = 1_800_000_000;
/** Longer than a transaction can take to get into the log. */
const SETTLED = 601;
const joined = (slot: string) => ({ slot, secret: Uint8Array.of(1), code: "code" });

/** Reads a complete log that holds only `news`. */
const noteLog = (store: Store, news: Partial<LogNews>, now = NOW) =>
  store.noteLog({ people: [], claims: [], keys: [], ...news }, LOG_START, now);

/** Adds a salary to `account` with transaction `hash`. */
function addSalary(store: Store, hash: string, account: string): void {
  store.salarySent(hash, account, NOW);
  store.salaryAdded(hash);
}

const batchOf = (name: string, size: number) =>
  Array.from({ length: size }, (_, i) => `${name} ${i}`);

test("a claim opens only one account, even after its salary was added", () => {
  const store = new Store(":memory:");
  assert(store.useForAccount("spent", "first"));
  assert(store.useForAccount("spent", "first"));
  assert(!store.useForAccount("spent", "second"));
  addSalary(store, "hash", "first");
  assert(!store.useForAccount("spent", "second"));
  assert(!store.useForAccount("spent", "first"));
});

test("each added salary brings free transactions, until they are used up", () => {
  const store = new Store(":memory:");
  addSalary(store, "one", "a");
  addSalary(store, "two", "a");
  assert.equal(store.freeTransactions("a"), 10);
  for (let i = 0; i < 10; i += 1) assert(store.takeFreeTransaction("a"));
  assert(!store.takeFreeTransaction("a"));
  assert.equal(store.freeTransactions("a"), 0);
});

test("a free transaction that the network refused is given back, even the last one", () => {
  const store = new Store(":memory:");
  addSalary(store, "one", "a");
  for (let left = 5; left > 0; left -= 1) {
    assert(store.takeFreeTransaction("a"));
    store.giveBackFreeTransaction("a");
    assert.equal(store.freeTransactions("a"), left);
    assert(store.takeFreeTransaction("a"));
  }
});

test("a salary counts once, whether its answer or the log tells of it first", () => {
  const store = new Store(":memory:");
  store.salarySent("one", "a", NOW);
  noteLog(store, { claims: [{ spent: "spent", txHash: "one" }] });
  assert.equal(store.freeTransactions("a"), 5);
  store.salaryAdded("one");
  assert.equal(store.freeTransactions("a"), 5);
  addSalary(store, "two", "a");
  noteLog(store, { claims: [{ spent: "another", txHash: "two" }] });
  assert.equal(store.freeTransactions("a"), 10);
});

test("a salary that someone else sent brings nothing, but its account is forgotten", () => {
  const store = new Store(":memory:");
  assert(store.useForAccount("spent", "a"));
  noteLog(store, { claims: [{ spent: "spent", txHash: "theirs" }] });
  assert.equal(store.freeTransactions("a"), 0);
  assert(!store.useForAccount("spent", "a"));
  assert(!store.useForAccount("spent", "b"));
});

test("a salary that failed, or that a complete log lacks, brings nothing", () => {
  const store = new Store(":memory:");
  store.salarySent("failed", "a", NOW);
  store.salaryFailed("failed");
  noteLog(store, { claims: [{ spent: "one", txHash: "failed" }] });
  store.salarySent("lost", "a", NOW);
  noteLog(store, {}, NOW + SETTLED);
  noteLog(store, { claims: [{ spent: "two", txHash: "lost" }] }, NOW + SETTLED);
  assert.equal(store.freeTransactions("a"), 0);
});

test("a key waits until its owner joined, and then in the queue", () => {
  const store = new Store(":memory:");
  const key = { slot: "a", sealed: "one" };
  store.leaveKeys([key, { slot: "b", sealed: "two" }], NOW);
  assert.deepEqual(store.peopleWithKeys(8), []);
  noteLog(store, { people: [joined("a")] });
  assert.deepEqual(store.peopleWithKeys(8), [joined("a")]);
  assert.deepEqual(store.waitingKeys("a"), [{ sealed: "one", batch: "a" }]);
  store.queueWaiting(key, "for its owner", "a", NOW);
  assert.deepEqual(store.peopleWithKeys(8), []);
  assert.deepEqual(store.nextKeys(8), ["for its owner"]);
});

test("text that is not a key is deleted and never queued", () => {
  const store = new Store(":memory:");
  const key = { slot: "a", sealed: "none" };
  store.leaveKeys([key], NOW);
  store.queueWaiting(key, null, "a", NOW);
  assert.deepEqual(store.waitingKeys("a"), []);
  assert.deepEqual(store.nextKeys(8), []);
});

test("others who fill a slot keep no key out of it", () => {
  const store = new Store(":memory:");
  for (let i = 0; i < 60; i += 1) store.leaveKeys([{ slot: "a", sealed: `key ${i}` }], NOW);
  store.leaveKeys([{ slot: "a", sealed: "key 0" }], NOW);
  store.leaveKeys([{ slot: "a", sealed: "another" }], NOW);
  assert.equal(store.waitingKeys("a").length, 61);
});

test("a key that is left again stays, and one that is not expires", () => {
  const store = new Store(":memory:");
  const kept = { slot: "a", sealed: "kept" };
  store.leaveKeys([kept, { slot: "b", sealed: "old" }], NOW);
  store.leaveKeys([kept], NOW + 300 * DAY);
  store.leaveKeys([{ slot: "c", sealed: "new" }], NOW + 500 * DAY);
  store.deleteOld(NOW + 500 * DAY);
  const counts = ["a", "b", "c"].map((slot) => store.waitingKeys(slot).length);
  assert.deepEqual(counts, [1, 0, 1]);
});

test("every batch gets a turn before one gets its second", () => {
  const store = new Store(":memory:");
  store.queueKeys(["a1", "a2", "a3"], NOW);
  store.queueKeys(["b1"], NOW + 1);
  assert.deepEqual(store.nextKeys(3), ["a1", "b1", "a2"]);
});

test("the keys left last come first", () => {
  const store = new Store(":memory:");
  store.leaveKeys([{ slot: "a", sealed: "A" }], NOW);
  store.leaveKeys([{ slot: "a", sealed: "z" }], NOW + DAY);
  assert.deepEqual(
    store.waitingKeys("a").map(({ sealed }) => sealed),
    ["z", "A"],
  );
});

test("many older batches do not hold up a new one", () => {
  const store = new Store(":memory:");
  for (let i = 0; i < 20; i += 1) store.queueKeys(batchOf(`old ${i}`, 50), NOW + i);
  const sendRound = (now: number) => {
    const round = store.nextKeys(8);
    store.noteSent(round, now);
    store.notePublished(round, now);
    return round;
  };
  sendRound(NOW + 100);
  store.queueKeys(["late"], NOW + 101);
  const rounds = [1, 2, 3].flatMap((i) => sendRound(NOW + 100 + i * 600));
  assert(rounds.includes("late"));
});

test("keys that waited for someone take every other place", () => {
  const store = new Store(":memory:");
  for (let i = 0; i < 8; i += 1) store.queueKeys(batchOf(`company ${i}`, 50), NOW);
  noteLog(store, { people: [joined("a"), joined("b")] });
  store.queueWaiting({ slot: "a", sealed: "one" }, "for a", "a", NOW + 1);
  assert(store.nextKeys(8).includes("for a"));
  for (const key of batchOf("for b", 100))
    store.queueWaiting({ slot: "b", sealed: key }, key, "b", NOW + 1);
  const waited = store.nextKeys(8).filter((key) => key.startsWith("for "));
  assert.equal(waited.length, 4);
});

test("keys that were sent go out again only when a complete log lacks them long after", () => {
  const store = new Store(":memory:");
  store.queueKeys(["arrived", "lost"], NOW);
  store.noteSent(["arrived", "lost"], NOW);
  assert.deepEqual(store.nextKeys(8), []);
  noteLog(store, { keys: ["arrived"] }, NOW + 60);
  assert.deepEqual(store.nextKeys(8), []);
  noteLog(store, {}, NOW + SETTLED);
  assert.deepEqual(store.nextKeys(8), ["lost"]);
});

test("a published key does not go out again on the same day, and is then forgotten", () => {
  const store = new Store(":memory:");
  store.queueKeys(["key"], NOW);
  store.notePublished(["key"], NOW);
  store.queueKeys(["key"], NOW + 60);
  assert.deepEqual(store.nextKeys(8), []);
  store.deleteOld(NOW + 2 * DAY);
  store.queueKeys(["key"], NOW + 2 * DAY);
  assert.deepEqual(store.nextKeys(8), ["key"]);
});

test("the place in the log is kept", () => {
  const store = new Store(":memory:");
  assert.deepEqual(store.position(), LOG_START);
  const position = { cursor: "12", seen: 7, digest: "ab", missing: 0 };
  store.noteLog({ people: [], claims: [], keys: [] }, position, NOW);
  assert.deepEqual(store.position(), position);
});
