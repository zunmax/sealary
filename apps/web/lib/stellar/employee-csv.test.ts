import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import type { Company } from "./company";
import { hasProblem, readEmployees } from "./employee-csv";

const USDC = 10_000_000n;
const company = { people: {} } as Company;

const read = (text: string) => readEmployees(new TextEncoder().encode(text).buffer, company);

/** The salary that a file with `delimiter` between its columns gives for `text`, or what to correct in it. */
function salaryOf(text: string, delimiter: "," | ";"): bigint | string | undefined {
  const line = (fields: string[]) => fields.join(delimiter);
  const address = Keypair.random().publicKey();
  const { rows } = read(
    [line(["name", "salary", "address"]), line(["Maya", text, address])].join("\n"),
  );
  return rows[0]?.problems.salary ?? rows[0]?.info.salary;
}

test("a salary that can mean two amounts has to be corrected", () => {
  assert.equal(
    salaryOf("1.500", ","),
    "This can mean 1500 or 1.5. Write it without a thousands separator, such as 1500.",
  );
  for (const text of ["1.500", "1,500"]) assert.match(String(salaryOf(text, ";")), /1500 or 1.5/);
});

test("a salary with one meaning is read", () => {
  assert.equal(salaryOf("1500", ";"), 1_500n * USDC);
  assert.equal(salaryOf("1500,25", ";"), (150_025n * USDC) / 100n);
  assert.equal(salaryOf('"1,500"', ","), 1_500n * USDC);
  assert.equal(salaryOf("1500.25", ","), (150_025n * USDC) / 100n);
  assert.equal(salaryOf("0.500", ","), USDC / 2n);
});

test("a file in another encoding is refused, and a byte order mark is left out", () => {
  const file = new TextEncoder().encode("name,salary,address\nJ?rgen,1500,G");
  file[file.indexOf("?".charCodeAt(0))] = 0xfc;
  assert.match(readEmployees(file.buffer, company).problem ?? "", /CSV UTF-8/);
  const address = Keypair.random().publicKey();
  const { rows } = read(`\uFEFFname,salary,address\nJürgen,1500,${address}`);
  assert.equal(rows[0]?.name, "Jürgen");
  assert.equal(rows.some(hasProblem), false);
});
