import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDateTime, formatDateTimeInFull, formatTimeOrYear } from "./format";

const thisYear = new Date().getFullYear();
/** 5 March at 14:02 in the time zone of this computer. */
const at = (year: number) => new Date(year, 2, 5, 14, 2).getTime() / 1000;

test("a time of another year shows its year", () => {
  assert.equal(formatDateTime(at(thisYear)), "5 Mar, 14:02");
  assert.equal(formatDateTime(at(thisYear - 1)), `5 Mar ${thisYear - 1}, 14:02`);
  assert.equal(formatTimeOrYear(at(thisYear)), "14:02");
  assert.equal(formatTimeOrYear(at(thisYear - 1)), String(thisYear - 1));
});

test("a time in full always shows its year and time zone", () => {
  const start = `5 Mar ${thisYear}, 14:02 `;
  const text = formatDateTimeInFull(at(thisYear));
  assert.ok(text.startsWith(start) && text.length > start.length, text);
});
