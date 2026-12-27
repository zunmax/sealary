import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Address, Keypair, Networks, Operation, rpc, type xdr } from "@stellar/stellar-sdk";
import { keypairSigner, type ChainClient } from "stellar-confidential-token-sdk";

import { SimulationError, failedContract, submitOperations } from "./tx";

const payer = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1));
const signer = keypairSigner(payer.secret(), Networks.TESTNET);
/** How long one round of polls takes. */
const POLL_MS = 12_000;
const { SUCCESS, NOT_FOUND } = rpc.Api.GetTransactionStatus;

/** Sends a transaction through a server that claims its time is over from the start, and finds it after `polls` polls. */
async function sendTo(t: TestContext, polls: number) {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  let polled = 0;
  const server = {
    getLedgerEntries: async () => ({
      entries: [{ val: { type: "account", account: { seqNum: 1n } } }],
    }),
    sendTransaction: async () => ({ status: "PENDING" }),
    pollTransaction: async () => {
      t.mock.timers.setTime(now + ++polled * POLL_MS);
      return {
        status: polled >= polls ? SUCCESS : NOT_FOUND,
        latestLedgerCloseTime: now / 1000 + 86_400,
      };
    },
  };
  const client = {
    server,
    cfg: { networkPassphrase: Networks.TESTNET },
  } as unknown as ChainClient;
  const pay = Operation.bumpSequence({ bumpTo: "2" });
  return submitOperations(client, signer, [pay], "Paying");
}

/** What the RPC tells about a call, as the kind of each event and the contract it is from. */
function eventsOf(...events: [kind: string, contract: Address][]) {
  return events.map(([kind, contract]) => {
    const topics = [{ type: "scvSymbol", value: kind }];
    const { contractId } = contract.toScAddress() as { contractId: unknown };
    return { event: { contractId, body: { v0: { topics } } } } as unknown as xdr.DiagnosticEvent;
  });
}

test("the contract that refused a call is told from one whose refusal was expected", () => {
  const [account, payroll, token] = [1, 2, 3].map((seed) =>
    Address.contract(new Uint8Array(32).fill(seed)),
  ) as [Address, Address, Address];
  const caught = eventsOf(
    ["fn_call", payroll],
    ["error", token],
    ["error", token],
    ["log", token],
    ["fn_return", payroll],
    ["error", account],
  );
  assert.equal(failedContract({ events: caught }), account.toString());
  const passedOn = eventsOf(["fn_call", payroll], ["error", token], ["error", payroll]);
  assert.equal(failedContract({ events: passedOn }), token.toString());
  assert.equal(failedContract({ events: [] }), null);
});

test("a server cannot call a transaction failed that still goes through", async (t) => {
  assert.match((await sendTo(t, 10)).hash, /^[0-9a-f]{64}$/);
});

test("a transaction that never shows up ends with its hash and without a promise", async (t) => {
  await assert.rejects(sendTo(t, Infinity), /probably did not go through.*tx [0-9a-f]{64}/);
});

test("a simulation error names itself and keeps the contract that failed", () => {
  const error = new SimulationError("Paying failed: refused", "CABC");
  assert.equal(error.name, "SimulationError");
  assert.equal(error.contract, "CABC");
  assert.ok(error instanceof Error);
});
