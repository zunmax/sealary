import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";

import { utf8 } from "../crypto/encryption";
import { askRelayer } from "../relayer/relayer-request";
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

test("only an answer of the relayer itself ends a request without a doubt", async (t) => {
  const ask = (body: string, status: number) => {
    t.mock.method(globalThis, "fetch", async () => new Response(body, { status }));
    return askRelayer("http://relayer", "/relay", z.object({ hash: z.string() }), {
      unanswered: "It may have gone through.",
    });
  };
  const inDoubt = /^Error: The relayer did not answer\. It may have gone through\.$/;
  await assert.rejects(ask("<html>", 502), inDoubt);
  await assert.rejects(ask('{"hash":', 200), inDoubt);
  await assert.rejects(ask('{"detail":"The salary was added before."}', 400), /added before/);
  assert.deepEqual(await ask('{"hash":"ab"}', 200), { hash: "ab" });
});
