import assert from "node:assert/strict";
import { test } from "node:test";

import { VaultConflict } from "./contract-account";

test("a vault conflict names itself and keeps the error that caused it", () => {
  const cause = new Error("AccountError::VaultConflict");
  const error = new VaultConflict({ cause });
  assert.equal(error.name, "VaultConflict");
  assert.equal(error.cause, cause);
  assert.ok(error instanceof Error);
});
