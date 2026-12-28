import assert from "node:assert/strict";
import { test } from "node:test";
import { SealaryClient, secretsFromRoots, type JoinedLog } from "@sealary/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { readiness } from "./readiness";

const WALLET = Keypair.random().publicKey();
const root = new Uint8Array(64).fill(1);

type State = Parameters<typeof readiness>[0];
const joined = (codes: JoinedLog["codes"]) => ({ missing: 0, codes }) as JoinedLog;
const NOT_JOINED = joined({});
const JOINED = joined({ [WALLET]: { code: "code" } } as unknown as JoinedLog["codes"]);
const ACCOUNT = {} as State["account"];

const signedIn = (state: Partial<State>): State => ({
  status: "connected",
  address: WALLET,
  secrets: secretsFromRoots(new SealaryClient(), { root, accountRoot: root }, WALLET),
  actor: {} as State["actor"],
  account: null,
  joined: NOT_JOINED,
  isLinked: false,
  ...state,
});

test("a new company creates its account", () => {
  assert.equal(readiness(signedIn({}), "employer"), "missing");
  assert.equal(readiness(signedIn({ account: ACCOUNT, isLinked: true }), "employer"), "ready");
});

test("a wallet that gets salaries is not used for a company before its owner agrees", () => {
  assert.equal(readiness(signedIn({ joined: JOINED }), "employer"), "unlinked");
  assert.equal(readiness(signedIn({ joined: JOINED, account: ACCOUNT }), "employer"), "unlinked");
  assert.equal(readiness(signedIn({ joined: JOINED, isLinked: true }), "employer"), "missing");
  assert.equal(readiness(signedIn({ account: ACCOUNT, isLinked: null }), "employer"), "ready");
});

test("a company page waits until it is known whether the wallet gets salaries", () => {
  const unknown = { account: ACCOUNT, isLinked: null };
  assert.equal(readiness(signedIn({ ...unknown, joined: JOINED }), "employer"), "reading");
  assert.equal(readiness(signedIn({ ...unknown, joined: null }), "employer"), "reading");
  assert.equal(readiness(signedIn({ joined: JOINED, isLinked: null }), "employer"), "reading");
});

test("an employee needs to have joined, not an account", () => {
  assert.equal(readiness(signedIn({}), "employee"), "missing");
  assert.equal(readiness(signedIn({ joined: JOINED }), "employee"), "ready");
  assert.equal(readiness(signedIn({ joined: null }), "employee"), "reading");
  assert.equal(readiness(signedIn({ joined: null, account: ACCOUNT }), "employee"), "ready");
});
