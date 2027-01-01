import assert from "node:assert/strict";
import { test } from "node:test";
import { shortAddress } from "@/lib/format";
import { cusdc, personRef, usdc } from "./app";
import { hidePrivate } from "./privacy";
import { readUnlocked } from "./reads";
import { MAYA, OMAR, USDC, testCompany } from "./test-company";

const app = testCompany();
const refOf = (id: string) => personRef(app.session.secrets, id);

test("private amounts are hidden, and public ones are not", () => {
  const amounts = [cusdc(5n * USDC), cusdc(-12_345_000_001n), usdc(985n * USDC)];
  assert.deepEqual(hidePrivate(amounts, app), ["hidden", "hidden", "985 USDC"]);
});

test("names become references everywhere in a result", () => {
  const result = {
    title: "Salary to Maya Lin",
    people: [{ name: "Omar", note: "Omar's salary: 5,250 cUSDC" }],
    company: "Harbor Labs",
  };
  assert.deepEqual(hidePrivate(result, app), {
    title: `Salary to ${refOf(MAYA)}`,
    people: [{ name: refOf(OMAR), note: `${refOf(OMAR)}'s salary: hidden` }],
    company: "the company",
  });
});

test("addresses are hidden, whole or shortened, except the user's own wallet", () => {
  const { address, accountId } = app.session;
  assert.deepEqual(hidePrivate([MAYA, `To ${shortAddress(accountId)}`, address], app), [
    "hidden address",
    "To hidden address",
    address,
  ]);
});

test("a name inside another word stays", () => {
  assert.equal(hidePrivate("Omarion paid", app), "Omarion paid");
});

/** The made-up company, in which Omar has another name. */
function withOmarAs(name: string): typeof app {
  const { company } = app;
  const person: typeof company.person = (id) =>
    id === OMAR ? { ...company.person(id), name } : company.person(id);
  return { ...app, company: { ...company, person } };
}

test("two people with one name are never shown as one of them", () => {
  const either = `${refOf(MAYA)} or ${refOf(OMAR)}`;
  assert.equal(hidePrivate("Salary to Maya Lin", withOmarAs("Maya Lin")), `Salary to ${either}`);
});

test("a name that is also a word does not show in Sealary's own sentences", () => {
  const text = "Some steps may already have finished.";
  assert.equal(hidePrivate(text, withOmarAs("May")), text);
});

test("a company named after an employee is hidden whole", () => {
  const named = { ...app, company: { ...app.company, name: "Maya Lin Studio" } };
  assert.equal(hidePrivate("Maya Lin Studio", named), "the company");
});

test("a payment proof is not used up by an agent that may not see details", async () => {
  await assert.rejects(
    readUnlocked(testCompany({ canSeeDetails: false }), "check_payment_proof", { proof: "x" }),
    /Verify page/,
  );
});

test("a reference does not show whose it is", () => {
  assert.match(refOf(MAYA), /^@p-[0-9a-f]{6}$/);
  assert.notEqual(refOf(MAYA), refOf(OMAR));
  const other = { ...app.session.secrets, accountRoot: new Uint8Array(64).fill(3) };
  assert.notEqual(personRef(other, MAYA), refOf(MAYA), "another account has other references");
});
