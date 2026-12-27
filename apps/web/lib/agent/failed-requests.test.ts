import assert from "node:assert/strict";
import { test } from "node:test";
import { FailedRequests } from "./failed-requests";

const tooMuch = () => Promise.reject(new Error("Too much"));
const covered = () => Promise.resolve("asks the user");

test("an agent cannot find out what is hidden by asking again and again", async () => {
  const failed = new FailedRequests();
  for (let i = 0; i < 5; i++) await assert.rejects(failed.limit(false, tooMuch), /Too much/);
  await assert.rejects(failed.limit(false, tooMuch), /Too many requests/);
  await assert.rejects(
    failed.limit(false, covered),
    /Too many requests/,
    "a request that would work tells something too",
  );
});

test("an approval starts the count again, and so does showing the details", async () => {
  const failed = new FailedRequests();
  for (let i = 0; i < 5; i++) await assert.rejects(failed.limit(false, tooMuch));
  failed.reset();
  for (let i = 0; i < 5; i++) await assert.rejects(failed.limit(false, tooMuch), /Too much/);
  for (let i = 0; i < 10; i++) await assert.rejects(failed.limit(true, tooMuch), /Too much/);
  assert.equal(await failed.limit(false, covered), "asks the user");
});
