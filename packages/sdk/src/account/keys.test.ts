import assert from "node:assert/strict";
import { test } from "node:test";

import { SignatureMismatch, privateReference, storageKey } from "./keys";

const roots = (seed: number) => ({
  root: new Uint8Array(64).fill(seed),
  accountRoot: new Uint8Array(64).fill(seed),
});

test("what a browser keeps for an account cannot be matched with it, nor with another entry of it", () => {
  const key = storageKey(roots(1), "state/token");
  assert.match(key, /^sealary:own:[0-9a-f]{32}$/);
  assert.equal(storageKey(roots(1), "state/token"), key);
  assert.notEqual(storageKey(roots(1), "salaries/token"), key);
  assert.notEqual(storageKey(roots(2), "state/token"), key);
});

test("a reference to someone depends on whose it is", () => {
  assert.match(privateReference(roots(1), "maya"), /^[0-9a-f]{6}$/);
  assert.notEqual(privateReference(roots(1), "maya"), privateReference(roots(2), "maya"));
});

test("a signature mismatch can be recognised by its name", () => {
  assert.equal(new SignatureMismatch().name, "SignatureMismatch");
});
