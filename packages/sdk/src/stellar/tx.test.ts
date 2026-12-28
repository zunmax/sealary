import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Address, Keypair, Networks, Operation, rpc, type xdr } from "@stellar/stellar-sdk";
import { keypairSigner, type ChainClient } from "stellar-confidential-token-sdk";

import { repeatLostReads } from "./http";
import {
  SimulationError,
  TransactionError,
  failedContract,
  submitOperations,
  type TransactionStatus,
} from "./tx";

const payer = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1));
const signer = keypairSigner(payer.secret(), Networks.TESTNET);
/** How long one round of polls takes. */
const POLL_MS = 12_000;
const { SUCCESS, NOT_FOUND, FAILED } = rpc.Api.GetTransactionStatus;

/** What goes wrong: how the server answers when it gets the transaction, which polls it does not answer, and how the
transaction ended when it is found. */
type Faults = {
  onSend?: () => { status: string };
  isLost?: (poll: number) => boolean;
  found?: typeof SUCCESS | typeof FAILED;
};

/** Sends a transaction through a server that claims its time is over from the start, and finds it after `polls` polls. */
async function sendTo(
  t: TestContext,
  polls: number,
  { onSend = () => ({ status: "PENDING" }), isLost, found = SUCCESS }: Faults = {},
) {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  let polled = 0;
  const server = {
    getLedgerEntries: async () => ({
      entries: [{ val: { type: "account", account: { seqNum: 1n } } }],
    }),
    sendTransaction: async () => onSend(),
    pollTransaction: async () => {
      t.mock.timers.setTime(now + ++polled * POLL_MS);
      if (isLost?.(polled)) throw new Error("Failed to fetch");
      return {
        status: polled >= polls ? found : NOT_FOUND,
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

/** Lets the pauses between two tries pass at once. */
const skipPauses = (t: TestContext) =>
  t.mock.method(globalThis, "setTimeout", (next: () => void) => setImmediate(next));

/** Fails unless `sending` ends with a `TransactionError` of this status and message, which names the transaction. */
const rejectsAs = (sending: Promise<unknown>, status: TransactionStatus, message: RegExp) =>
  assert.rejects(sending, (error: unknown) => {
    assert.ok(error instanceof TransactionError);
    assert.equal(error.status, status);
    assert.match(error.hash, /^[0-9a-f]{64}$/);
    assert.match(error.message, message);
    return true;
  });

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
  await rejectsAs(sendTo(t, Infinity), "unknown", /probably did not go through.*tx [0-9a-f]{64}/);
});

test("a transaction that the network does not take is reported as refused", async (t) => {
  const answered = (status: string) => sendTo(t, 1, { onSend: () => ({ status }) });
  await rejectsAs(answered("ERROR"), "refused", /was rejected/);
  t.mock.timers.reset();
  await rejectsAs(answered("TRY_AGAIN_LATER"), "refused", /the network is busy/);
});

test("a transaction that failed in a ledger is reported as failed", async (t) => {
  await rejectsAs(sendTo(t, 1, { found: FAILED }), "failed", /Paying failed.*tx [0-9a-f]{64}/);
});

test("a lost connection after sending does not end the wait", async (t) => {
  skipPauses(t);
  assert.match((await sendTo(t, 3, { isLost: (poll) => poll === 1 })).hash, /^[0-9a-f]{64}$/);
});

test("a gateway error on sending is looked up, since the transaction may have arrived", async (t) => {
  const onSend = () => {
    throw new Error("Request failed with status code 504");
  };
  assert.match((await sendTo(t, 1, { onSend })).hash, /^[0-9a-f]{64}$/);
});

test("a transaction that nobody could look up is reported as unknown", async (t) => {
  skipPauses(t);
  const sending = sendTo(t, Infinity, { isLost: () => true });
  await rejectsAs(sending, "unknown", /may have gone through.*tx [0-9a-f]{64}/);
});

test("a read waits for a server that has seen the last confirmed transaction", async (t) => {
  skipPauses(t);
  const answers = [{ latestLedger: 9, ledger: 9 }, { latestLedger: 8 }, { latestLedger: 9 }];
  const http = {
    makeRequest: async () => ({ data: { result: answers.shift() } }),
  } as unknown as rpc.Server["httpClient"];
  repeatLostReads(http);
  const ask = (method: string) =>
    http.makeRequest<unknown>({ url: "", method: "post", data: { method } });
  await ask("getTransaction");
  assert.deepEqual((await ask("getLedgerEntries")).data, { result: { latestLedger: 9 } });
  assert.equal(answers.length, 0);
});

test("a simulation error names itself and keeps the contract that failed", () => {
  const error = new SimulationError("Paying failed: refused", "CABC");
  assert.equal(error.name, "SimulationError");
  assert.equal(error.contract, "CABC");
  assert.ok(error instanceof Error);
});
