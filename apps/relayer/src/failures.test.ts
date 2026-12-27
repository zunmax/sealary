import assert from "node:assert/strict";
import { test } from "node:test";

import { Failures } from "./failures";

test("an account whose transactions keep failing waits a day, and nobody else does", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const failures = new Failures();
  for (let i = 0; i < 5; i += 1) {
    failures.check("one");
    failures.note("one");
  }
  assert.throws(() => {
    failures.check("one");
  }, /failed today/);
  failures.check("other");
  t.mock.timers.tick(86_400_000);
  failures.check("one");
});
