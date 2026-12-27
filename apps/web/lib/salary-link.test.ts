import assert from "node:assert/strict";
import { test } from "node:test";
import { openReadingKeyText, readingKeyText } from "@sealary/sdk";
import { hasSalaryKey, keyInLink, salaryLink } from "./salary-link";

const ROOT = new Uint8Array(32).fill(7);
const COMPANY = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM";
const PERSON = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const key = readingKeyText(ROOT, COMPANY, PERSON);
const link = salaryLink("https://sealary.example", key);
const passed = openReadingKeyText(key);

test("the key of a salary link stays in the part that no server sees", () => {
  const url = new URL(link);
  assert.equal(passed?.company, COMPANY);
  assert.equal(url.pathname, "/employee/wallet");
  assert.equal(url.search, "");
  assert.ok(hasSalaryKey(url.hash));
  assert.deepEqual(keyInLink(url.hash), passed);
});

test("a pasted link opens with spaces around it, and so does its key alone", () => {
  assert.deepEqual(keyInLink(` ${link}\n`), passed);
  assert.deepEqual(keyInLink(key), passed);
});

test("other text holds no key", () => {
  for (const text of ["", "hello", "https://sealary.example/employee/wallet", link.slice(0, -4)])
    assert.equal(keyInLink(text), null);
});
