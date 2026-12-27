import assert from "node:assert/strict";
import { test } from "node:test";
import { parseUsdc, plainStroops } from "./amounts";

test("typed amounts are read exactly", () => {
  assert.equal(parseUsdc("1500"), 15_000_000_000n);
  assert.equal(parseUsdc(" 1,500.25 "), 15_002_500_000n);
  assert.equal(parseUsdc("0.0000001"), 1n);
  assert.equal(parseUsdc(".5"), 5_000_000n);
});

test("anything that could mean another amount is refused", () => {
  for (const text of ["1,5", "1.500,25", "15,00", "1e3", "0x10", "5 USDC", "1 500", "0.00000001"])
    assert.equal(parseUsdc(text), null, text);
});

test("nothing, zero and negative amounts are refused", () => {
  for (const text of ["", ".", "0", "0.0", "-5", "−5", "+5"])
    assert.equal(parseUsdc(text), null, text);
});

test("amounts are written without losing a stroop", () => {
  assert.equal(plainStroops(12_000_000_000n), "1200");
  assert.equal(plainStroops(12_005_000_000n), "1200.50");
  assert.equal(plainStroops(1n), "0.0000001");
  assert.equal(plainStroops(-15_000_000n), "-1.50");
});
