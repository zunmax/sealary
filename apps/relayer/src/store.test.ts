import assert from "node:assert/strict";
import { test } from "node:test";
import { LOG_START } from "@sealary/sdk";

import { Store } from "./store";

const DAY = 86_400;
const NOW = 1_800_000_000;
const joined = (slot: string) => ({ slot, secret: Uint8Array.of(1), code: "code" });

test("a claim opens only one account, even after its salary was added", () => {
  const store = new Store(":memory:");
  assert(store.useForAccount("spent", "first"));
  assert(store.useForAccount("spent", "first"));
  assert(!store.useForAccount("spent", "second"));
  store.salaryAdded("first", 5);
  assert(!store.useForAccount("spent", "second"));
  assert(!store.useForAccount("spent", "first"));
});

test("each added salary brings free transactions, until they are used up", () => {
  const store = new Store(":memory:");
  store.salaryAdded("a", 2);
  store.salaryAdded("a", 1);
  assert.equal(store.freeTransactions("a"), 3);
  for (let i = 0; i < 3; i += 1) assert(store.takeFreeTransaction("a"));
  assert(!store.takeFreeTransaction("a"));
  assert.equal(store.freeTransactions("a"), 0);
});

test("a key waits until its owner joined, and then in the queue", () => {
  const store = new Store(":memory:");
  const key = { slot: "a", sealed: "one" };
  store.leaveKeys([key, { slot: "b", sealed: "two" }], NOW);
  assert.deepEqual(store.peopleWithKeys(8), []);
  store.noteJoined([joined("a")], LOG_START);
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
  const counts = ["a", "b", "c"].map((slot) => store.waitingKeys(slot).length);
  assert.deepEqual(counts, [1, 0, 1]);
});

test("every batch gets a turn before one gets its second", () => {
  const store = new Store(":memory:");
  store.queueKeys(["a1", "a2", "a3"], NOW);
  store.queueKeys(["b1"], NOW + 1);
  assert.deepEqual(store.nextKeys(3), ["a1", "b1", "a2"]);
});

test("a published key does not go out again on the same day, and is then forgotten", () => {
  const store = new Store(":memory:");
  store.queueKeys(["key"], NOW);
  store.notePublished(["key"], NOW);
  store.queueKeys(["key"], NOW + 60);
  assert.deepEqual(store.nextKeys(8), []);
  store.notePublished([], NOW + 2 * DAY);
  store.queueKeys(["key"], NOW + 2 * DAY);
  assert.deepEqual(store.nextKeys(8), ["key"]);
});

test("the place in the log is kept", () => {
  const store = new Store(":memory:");
  assert.deepEqual(store.position(), LOG_START);
  const position = { cursor: "12", seen: 7, digest: "ab", missing: 0 };
  store.noteJoined([], position);
  assert.deepEqual(store.position(), position);
});
