import assert from "node:assert/strict";
import { test } from "node:test";

import { decrypt, encrypt, utf8 } from "./encryption";

const key = new Uint8Array(32).fill(7);
const aad = utf8("sealary/test");

test("a sealed note opens again with the same key and aad", async () => {
  const plaintext = utf8("hello");
  const sealed = await encrypt(key, aad, plaintext);
  assert.deepEqual(await decrypt(key, aad, sealed), plaintext);
});

test("decrypting with the wrong key throws and keeps the underlying error as cause", async () => {
  const sealed = await encrypt(key, aad, utf8("hello"));
  const wrongKey = new Uint8Array(32).fill(8);
  await assert.rejects(decrypt(wrongKey, aad, sealed), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /could not be decrypted/);
    assert.notEqual(error.cause, undefined);
    return true;
  });
});
