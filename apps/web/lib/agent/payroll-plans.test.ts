import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { addDays, formatDayInFull, localDay } from "@/lib/calendar";
import { addEmployees, paySalaries, scheduleSalaries, updateEmployee } from "./payroll-plans";
import { MAYA, OMAR, USDC, testCompany } from "./test-company";

const LAST_RUN = { id: 0, paid: 2, opensAt: new Date(2026, 11, 26, 0, 26).getTime() / 1000 };

test("an approval to pay shows everyone, the total with the fee, and the last run", async () => {
  const plan = await paySalaries(testCompany({ runs: [LAST_RUN] }), {});
  assert.equal(plan.title, "Pay 2 salaries");
  /** The fee is 0.20 USDC for each salary. */
  assert.equal(plan.approve, "Pay 8,250.40 cUSDC");
  assert.deepEqual(plan.facts, [
    { label: "Total", value: "8,250.40 cUSDC" },
    { label: "Of which Sealary's fee", value: "0.40 cUSDC" },
    { label: "Last run", value: "Sat, 26 Dec 2026, paid 2 employees" },
  ]);
  assert.deepEqual(plan.people, [
    { name: "Maya Lin", detail: "Designer", amount: "3,000 cUSDC", address: undefined },
    { name: "Omar", detail: "Engineer", amount: "5,250 cUSDC", address: undefined },
  ]);
});

test("two people with one name are told apart by their addresses", async () => {
  const app = testCompany();
  const maya = app.company.person(MAYA);
  const people: typeof app.company.people = {
    ...app.company.people,
    [OMAR]: { ...maya, name: "maya lin" },
  };
  const person = (id: string) => people[id] ?? maya;
  const plan = await paySalaries({ ...app, company: { ...app.company, people, person } }, {});
  assert.deepEqual(
    plan.people?.map(({ address }) => address),
    [MAYA, OMAR],
  );
});

test("a new employee whose address copies a known one stands out", async () => {
  const address = Keypair.random().publicKey();
  const original = `${address.slice(0, 4)}${"A".repeat(48)}${address.slice(-4)}`;
  const add = (paidTo: string) =>
    addEmployees(testCompany({ paid: [{ counterparty: paidTo, at: 1 }] }), {
      employees: [{ name: "Sofia", role: "", salary: "10", address }],
    });
  const [fact] = (await add(original)).facts;
  assert.equal(fact?.label, "Almost the same address as one you know");
  assert.deepEqual((await add(OMAR)).facts, []);
});

test("an agent that may not see details cannot confirm a guessed salary", async () => {
  const guess = { employee: "Maya Lin", salary: "3000" };
  await assert.rejects(updateEmployee(testCompany(), guess), /changes nothing/);
  const plan = await updateEmployee(testCompany({ canSeeDetails: false }), guess);
  assert.match(plan.note ?? "", /saved already/);
  assert.deepEqual(await plan.run(() => undefined), {});
});

test("an amount that differs from the salary stands out", async () => {
  const plan = await paySalaries(testCompany(), {
    employees: ["Maya Lin"],
    amounts: [{ employee: "Maya Lin", amount: "9,000" }],
  });
  assert.deepEqual(plan.people, [
    {
      name: "Maya Lin",
      detail: "Usually 3,000 cUSDC · Designer",
      amount: "9,000 cUSDC",
      address: undefined,
    },
  ]);
});

test("someone named twice is paid once", async () => {
  const plan = await paySalaries(testCompany(), { employees: ["Omar", "omar"] });
  assert.equal(plan.people?.length, 1);
});

test("a run that cannot be right is refused before anyone is asked", async () => {
  await assert.rejects(paySalaries(testCompany({ openRun: { id: 3 } }), {}), /Run 4 is still open/);
  await assert.rejects(paySalaries(testCompany({ balance: 8_250n * USDC }), {}), /come to more/);
  await assert.rejects(paySalaries(testCompany(), { employees: ["Sofia"] }), /No employee/);
  await assert.rejects(
    paySalaries(testCompany(), {
      employees: ["Maya Lin"],
      amounts: [{ employee: "Omar", amount: "1" }],
    }),
    /Omar, who is not in this run/,
  );
});

test("a payday on another weekday than the user said is refused", async () => {
  const payday = addDays(localDay(new Date()), 3);
  const weekdays = [payday, addDays(payday, 1)].map(
    (day) => formatDayInFull(day).split(",")[0] as "Friday",
  );
  const [right = "Friday", wrong = "Friday"] = weekdays;
  const ask = { payday, time: "09:00" };
  await assert.rejects(scheduleSalaries(testCompany(), { ...ask, weekday: wrong }), /not a/);
  const plan = await scheduleSalaries(testCompany(), { ...ask, weekday: right });
  assert.equal(plan.title, "Schedule pay for 2 employees");
  assert.match(plan.facts[0]?.value ?? "", /at 09:00$/);
});
