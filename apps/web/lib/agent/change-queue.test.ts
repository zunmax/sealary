import assert from "node:assert/strict";
import { test } from "node:test";
import { ChangeQueue, NotApprovedError } from "./change-queue";

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("changes run one at a time, in the order they came", async () => {
  const queue = new ChangeQueue();
  const seen: string[] = [];
  const change = (name: string, ms: number) => async () => {
    seen.push(`${name} starts`);
    await later(ms);
    seen.push(`${name} ends`);
    return { name };
  };
  await Promise.all([
    queue.run("a", change("a", 20)),
    queue.run("b", change("b", 5)),
    queue.run("c", change("c", 1)),
  ]);
  assert.deepEqual(seen, ["a starts", "a ends", "b starts", "b ends", "c starts", "c ends"]);
});

test("the same request, sent again while the first runs, pays only once", async () => {
  const queue = new ChangeQueue();
  let payments = 0;
  const pay = async () => {
    await later(10);
    return { payment: ++payments };
  };
  const [first, repeated] = await Promise.all([queue.run("pay", pay), queue.run("pay", pay)]);
  assert.equal(payments, 1);
  assert.equal(first.payment, 1);
  assert.equal(repeated.payment, 1);
  assert.match(String(repeated.note), /done only once/);
});

test("after it ended, the same request is asked again", async () => {
  const queue = new ChangeQueue();
  let approvals = 0;
  const ask = async () => ({ approvals: ++approvals });
  await queue.run("pay", ask);
  await queue.run("pay", ask);
  assert.equal(approvals, 2);
});

test("a declined change also stops those that waited behind it", async () => {
  const queue = new ChangeQueue();
  let isPaid = false;
  const declined = queue.run("share", async () => {
    await later(5);
    throw new NotApprovedError("Declined");
  });
  const waiting = queue.run("pay", async () => {
    isPaid = true;
    return {};
  });
  await assert.rejects(declined, /Declined/);
  await assert.rejects(waiting, /nothing was done/);
  assert.equal(isPaid, false);
  assert.deepEqual(await queue.run("pay later", async () => ({ done: true })), { done: true });
});

test("an agent that keeps asking after three refusals is not heard for ten minutes", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const queue = new ChangeQueue();
  const decline = () => Promise.reject(new NotApprovedError("Declined"));
  const approve = async () => {
    queue.approved();
    return { done: true };
  };
  for (const change of [decline, decline]) await assert.rejects(queue.run("a", change), /Declined/);
  assert.deepEqual(await queue.run("b", approve), { done: true });
  for (const change of [decline, decline, decline])
    await assert.rejects(queue.run("a", change), /Declined/);
  await assert.rejects(queue.run("b", approve), /no new one for 10 minutes/);
  t.mock.timers.tick(10 * 60_000);
  assert.deepEqual(await queue.run("b", approve), { done: true });
});

test("a change that fails for another reason does not stop the next one", async () => {
  const queue = new ChangeQueue();
  const failed = queue.run("a", () => Promise.reject(new Error("Stellar is busy")));
  const next = queue.run("b", async () => ({ done: true }));
  await assert.rejects(failed, /Stellar is busy/);
  assert.deepEqual(await next, { done: true });
});
