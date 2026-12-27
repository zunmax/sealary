import assert from "node:assert/strict";
import { test } from "node:test";
import { recipientFact } from "./recipient";
import { MAYA, PAYROLL, testCompany } from "./test-company";

const STRANGER = "GDUMOOO4N5EDYTM2EIF365Y73Y2L6QZXFWVBE6B2VTQSW5VDKCSKOXKF";
/** The same first and last characters as Maya's address, which is what people compare. */
const COPYCAT = `${MAYA.slice(0, 4)}${"A".repeat(48)}${MAYA.slice(-4)}`;
const PAID_AT = Date.parse("2026-12-01T12:00:00Z") / 1000;

test("an approval names the people and wallets the user knows", () => {
  const app = testCompany();
  assert.equal(recipientFact(app, MAYA).value, "Maya Lin, on your payroll");
  assert.equal(recipientFact(app, app.session.address).value, "Your own wallet");
  assert.equal(recipientFact(app, app.session.accountId).value, "Your own private account");
});

test("an approval warns about a new address", () => {
  assert.match(recipientFact(testCompany(), STRANGER).value, /never sent money there/);
});

test("an approval warns about an address made to look like a known one", () => {
  assert.match(recipientFact(testCompany(), COPYCAT).value, /almost the same.*Maya Lin/);
  const app = testCompany({ paid: [{ counterparty: STRANGER, at: PAID_AT }] });
  const copy = `${STRANGER.slice(0, 4)}${"B".repeat(48)}${STRANGER.slice(-4)}`;
  assert.match(recipientFact(app, copy).value, /almost the same.*you paid it before/);
});

test("only money that the user sent makes an address familiar", () => {
  const sent = testCompany({ paid: [{ counterparty: STRANGER, at: PAID_AT }] });
  assert.match(recipientFact(sent, STRANGER).value, /before, last on Tue, 1 Dec 2026/);
  const received = testCompany({
    paid: [{ counterparty: STRANGER, at: PAID_AT, kind: "received" }],
  });
  assert.match(recipientFact(received, STRANGER).value, /never sent money there/);
});

test("money cannot be sent to the payroll contract, where it would be lost", () => {
  assert.throws(() => recipientFact(testCompany(), PAYROLL), /would be lost/);
});
