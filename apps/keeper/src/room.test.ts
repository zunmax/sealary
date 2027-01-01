import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused } from "service-kit/refused";

import { Room } from "./room";
import { Store, type ScheduledRun } from "./store";

const XLM = 10_000_000n;
const DAY = 86_400;
const LOCKS_PER_PAYMENT = 25;

const runOf = (payroll: string, salaries: number, inDays: number): ScheduledRun => ({
  payroll,
  runId: 0,
  dueAt: Math.floor(Date.now() / 1000) + inDays * DAY,
  escrow: "money",
  payments: Array.from({ length: Math.ceil(salaries / LOCKS_PER_PAYMENT) }, (_, i) => ({
    locks: Array.from(
      { length: Math.min(LOCKS_PER_PAYMENT, salaries - i * LOCKS_PER_PAYMENT) },
      (_, k) => `${i}-${k}`,
    ),
    data: Uint8Array.of(1),
  })),
});

const opener = (visitor: string, site: string) => ({ visitor, site });

/** A keeper that takes `salariesADay`, and how many runs of `salaries` it takes from `who`, one after another. */
function keeper(balance: bigint, salariesADay = 100_000) {
  const store = new Store(":memory:");
  const room = new Room(store, salariesADay);
  let payrolls = 0;
  const fill = (who: ReturnType<typeof opener>, salaries: number): number => {
    for (let taken = 0; ; taken++) {
      const payroll = `payroll ${payrolls++}`;
      try {
        room.check(who, payroll, salaries, balance);
      } catch (e) {
        assert(e instanceof Refused);
        return taken;
      }
      room.take(who, runOf(payroll, salaries, 150), salaries);
    }
  };
  return { store, room, fill };
}

test("runs that wait for a far payday cannot use up the keeper's XLM for everyone else", () => {
  /** Enough for 4,000 salaries: 800 of them for one visitor and 1,600 for one site. */
  const { fill, room } = keeper(1000n * XLM);
  assert.equal(fill(opener("a", "one"), 200), 4);
  assert.equal(fill(opener("b", "one"), 200), 4);
  assert.equal(fill(opener("c", "one"), 200), 0);
  assert.doesNotThrow(() => room.check(opener("d", "two"), "company", 200, 1000n * XLM));
});

test("one visitor cannot fill the queue with tiny runs", () => {
  const { fill } = keeper(10_000n * XLM);
  assert.equal(fill(opener("a", "one"), 1), 30);
});

test("a cancelled run makes room for its visitor again", () => {
  const { store, fill, room } = keeper(1000n * XLM);
  const who = opener("a", "one");
  fill(who, 200);
  assert.throws(() => room.check(who, "company", 200, 1000n * XLM), Refused);
  store.remove({ payroll: "payroll 0", runId: 0 }, false);
  assert.doesNotThrow(() => room.check(who, "company", 200, 1000n * XLM));
});

test("only runs that were not cancelled count toward the share of a day", () => {
  /** With 5,000 salaries a day, one visitor gets 1,000 of them. */
  const { store, fill, room } = keeper(10_000n * XLM, 5_000);
  const who = opener("a", "one");
  assert.equal(fill(who, 200), 5);
  store.remove({ payroll: "payroll 0", runId: 0 }, true);
  assert.throws(() => room.check(who, "company", 200, 10_000n * XLM), Refused);
  store.remove({ payroll: "payroll 1", runId: 0 }, false);
  assert.doesNotThrow(() => room.check(who, "company", 200, 10_000n * XLM));
});
