import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";

import { utf8 } from "../crypto/encryption";
import { parseJsonBytes } from "./outside-data";

const note = z.object({ amount: z.string() });

test("decrypted JSON is read as its schema describes it", () => {
  assert.deepEqual(parseJsonBytes(note, utf8('{"amount":"5"}')), { amount: "5" });
});

test("an error about decrypted data never quotes the data", () => {
  for (const text of ["secret salary", '{"amount":123456}']) {
    assert.throws(
      () => parseJsonBytes(note, utf8(text)),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message, "This encrypted data uses an unknown format.");
        assert.doesNotMatch(String(error.cause), /secret|123456/);
        return true;
      },
    );
  }
});
