import assert from "node:assert/strict";
import { test } from "node:test";
import { csvField } from "./download-csv";

test("a name never starts a formula, whichever separator the spreadsheet uses", () => {
  assert.equal(csvField("=1+1"), `"'=1+1"`);
  assert.equal(csvField("Salary to x;=1+1;y"), `"Salary to x;'=1+1;y"`);
  assert.equal(csvField("x, @SUM(A1)"), `"x, '@SUM(A1)"`);
  assert.equal(csvField("x;\t=1"), `"x;\t'=1"`);
});

test("text and amounts stay as they are", () => {
  assert.equal(csvField("-12.5"), `"-12.5"`);
  assert.equal(csvField('Maya "M" Lin-Reyes'), `"Maya ""M"" Lin-Reyes"`);
});
