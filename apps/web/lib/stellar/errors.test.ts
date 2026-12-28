import assert from "node:assert/strict";
import { test } from "node:test";
import { explain } from "./errors";

const explained = (message: string) => explain(new Error(message));

test("a lost connection reads the same in every browser", () => {
  for (const message of [
    "Failed to fetch",
    "Load failed",
    "NetworkError when attempting to fetch resource.",
    "timeout of 30000 ms exceeded",
    "Request failed with status code 503",
    "Request failed with status code 429",
  ])
    assert.match(explained(message), /did not answer\. Check your connection/, message);
});

test("an error that only sounds like a lost connection keeps its own words", () => {
  for (const message of [
    "Upload failed: no reason was given",
    "Request failed with status code 400",
    "Sending was not found in time, so it probably did not go through. Look at your history before you try again (tx ab12).",
  ])
    assert.equal(explained(message), message);
});
