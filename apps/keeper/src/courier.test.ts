import assert from "node:assert/strict";
import { test } from "node:test";

import { burnsInTurn, retryPause } from "./courier";

test("a burn that never works does not keep the others in its transaction waiting", () => {
  const burns = Array.from({ length: 20 }, (_, i) => i);
  assert.deepEqual(burnsInTurn(burns, 0), [0, 1, 2]);
  const tried = Array.from({ length: 7 }, (_, failures) => burnsInTurn(burns, failures)).flat();
  assert.equal(new Set(tried).size, burns.length);
  assert.deepEqual(burnsInTurn([5], 9), [5]);
  assert.deepEqual(burnsInTurn([], 1), []);
});

test("a transfer that keeps failing is tried only a few times in its day", () => {
  let [seconds, tries] = [0, 0];
  while (seconds < 86_400) {
    tries += 1;
    seconds += retryPause({ failures: tries });
  }
  assert.equal(tries, 9);
  assert.equal(retryPause({ failures: 0 }), 300);
});
