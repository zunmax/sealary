import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf, amountOf, findEmployee, needChanges, personRef } from "./app";
import { MAYA, OMAR, USDC, testCompany } from "./test-company";

test("with Read only on, an agent can change nothing", () => {
  assert.throws(() => needChanges(testCompany({ isReadOnly: true })), /lets agents only read/);
  needChanges(testCompany());
});

test("an employee is found by name, reference or address, and never guessed", () => {
  const app = testCompany();
  const { company, session } = app;
  for (const text of ["maya lin", " Maya Lin ", personRef(session.secrets, MAYA), MAYA])
    assert.equal(findEmployee(app, text), MAYA);
  assert.throws(() => findEmployee(app, "Maya"), /matches "Maya"/);
  const twins = { ...company, person: () => ({ ...company.person(OMAR), name: "Omar" }) };
  assert.throws(() => findEmployee({ ...app, company: twins }, "Omar"), /2 employees are named/);
});

test("an error never repeats what an agent said to one that may not see names", () => {
  const app = testCompany({ canSeeDetails: false });
  assert.throws(
    () => findEmployee(app, "Maya Lin, Omar, Sofia"),
    (e: Error) => !/Maya|Omar|Sofia|@p-/.test(e.message),
  );
});

test("amounts and addresses that are not exact are refused", () => {
  assert.equal(amountOf("all", 7n * USDC), 7n * USDC);
  assert.throws(() => amountOf("all"), /not an amount/);
  assert.throws(() => amountOf("all", 0n), /nothing there/);
  assert.throws(() => amountOf("-5"), /not an amount/);
  assert.throws(() => addressOf(MAYA.slice(0, -1)), /not a Stellar address/);
  assert.throws(() => addressOf(`${MAYA.slice(0, -1)}A`), /not a Stellar address/);
});
