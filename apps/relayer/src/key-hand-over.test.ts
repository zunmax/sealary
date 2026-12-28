import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  LOG_START,
  SEALED_KEY_BYTES,
  SealaryClient,
  base64,
  openReadingKey,
  paymentCodeKeys,
  signPaymentCode,
  waitingKeyFor,
  type LogEntry,
  type PassedKey,
} from "@sealary/sdk";
import { Keypair, StrKey } from "@stellar/stellar-sdk";

import { KeyHandOver } from "./key-hand-over";
import { Store } from "./store";

const client = new SealaryClient();
const { token } = client.deployment;
const ROUND_BYTES = 8 * SEALED_KEY_BYTES;
const ROUND_SECONDS = 600;
const NOW = 1_800_000_000;

/** Someone who joins with a payment code that they signed. */
async function newPerson(seed: number) {
  const wallet = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(seed));
  const accountRoot = new Uint8Array(64).fill(seed);
  const owner = wallet.publicKey();
  const signed = await signPaymentCode(
    client,
    (message) => Promise.resolve(wallet.signMessage(message)),
    { owner, accountRoot },
  );
  const entry: LogEntry = {
    kind: "join",
    signed,
    code: new Uint8Array(),
    id: String(seed),
    txHash: "",
    at: NOW,
  };
  return { owner, entry, keys: paymentCodeKeys(accountRoot) };
}

const company = (seed: number) => StrKey.encodeContract(new Uint8Array(32).fill(seed));
const keyFrom = (seed: number, person: string) =>
  waitingKeyFor(token, new Uint8Array(64).fill(seed), company(seed), person);

/** A relayer whose token has `log`, some time after its first round. Its `rounds` are what it published since. While `isDown`
publishing fails before a round is sent, and while `isAnswerLost` after it arrived. */
async function relayer(t: TestContext, log: LogEntry[]) {
  t.mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
  const store = new Store(":memory:");
  const state = { rounds: [] as Uint8Array[], isDown: false, isAnswerLost: false, missing: 0 };
  const outside = {
    readLog: ({ seen }: { seen: number }) =>
      Promise.resolve({
        entries: log.slice(seen),
        position: { ...LOG_START, seen: log.length, missing: state.missing },
      }),
    publish: (sealed: Uint8Array, onSend: () => void) => {
      if (state.isDown) return Promise.reject(new Error("The network is down."));
      onSend();
      state.rounds.push(sealed);
      return state.isAnswerLost
        ? Promise.reject(new Error("The answer got lost."))
        : Promise.resolve();
    },
  };
  const handOver = new KeyHandOver(client, store, outside, ROUND_SECONDS);
  const people = log.splice(0);
  await handOver.run();
  log.push(...people);
  state.rounds = [];
  /** Lets the time until the next round pass, and runs it. */
  const nextRound = () => {
    t.mock.timers.tick(ROUND_SECONDS * 1000);
    return handOver.run();
  };
  return { store, state, handOver, nextRound };
}

async function keysIn(
  rounds: Uint8Array[],
  keys: ReturnType<typeof paymentCodeKeys>,
): Promise<PassedKey[]> {
  const found: PassedKey[] = [];
  for (const round of rounds)
    for (let at = 0; at < round.length; at += SEALED_KEY_BYTES) {
      const passed = await openReadingKey(keys, round.subarray(at, at + SEALED_KEY_BYTES));
      if (passed) found.push(passed);
    }
  return found;
}

const sizes = (rounds: Uint8Array[]) => rounds.map(({ length }) => length);

test("a person who joins gets their keys, and nobody else can open them", async (t) => {
  const [person, other] = [await newPerson(1), await newPerson(2)];
  const log: LogEntry[] = [];
  const { store, state, handOver, nextRound } = await relayer(t, log);
  store.leaveKeys([await keyFrom(5, person.owner)], NOW);
  store.leaveKeys([await keyFrom(6, person.owner)], NOW);
  await handOver.run();
  assert.equal(state.rounds.length, 0);

  log.push(person.entry);
  await handOver.run();
  assert.deepEqual(sizes(state.rounds), [ROUND_BYTES]);
  const companies = (await keysIn(state.rounds, person.keys)).map(({ company: from }) => from);
  assert.deepEqual(companies.sort(), [company(5), company(6)].sort());
  assert.deepEqual(await keysIn(state.rounds, other.keys), []);

  state.rounds = [];
  await nextRound();
  assert.deepEqual(await keysIn(state.rounds, person.keys), []);
});

test("joining looks the same when no key was waiting", async (t) => {
  const person = await newPerson(1);
  const { state, handOver } = await relayer(t, [person.entry]);
  await handOver.run();
  assert.deepEqual(sizes(state.rounds), [ROUND_BYTES]);
  assert.deepEqual(await keysIn(state.rounds, person.keys), []);
});

test("a round goes out at its time, whether a key is due or not", async (t) => {
  const { store, state, handOver, nextRound } = await relayer(t, []);
  await handOver.run();
  assert.equal(state.rounds.length, 0);
  await nextRound();
  store.queueKeys([base64(new Uint8Array(SEALED_KEY_BYTES).fill(1))], NOW);
  await handOver.run();
  assert.equal(state.rounds.length, 1);
  await nextRound();
  assert.deepEqual(sizes(state.rounds), [ROUND_BYTES, ROUND_BYTES]);
});

test("a key that is left after its owner joined goes out in the next round", async (t) => {
  const person = await newPerson(1);
  const { store, state, handOver, nextRound } = await relayer(t, [person.entry]);
  await handOver.run();
  store.leaveKeys([await keyFrom(5, person.owner)], NOW);
  await handOver.run();
  assert.equal(state.rounds.length, 1);
  await nextRound();
  assert.equal((await keysIn(state.rounds, person.keys)).length, 1);
});

test("what could not be sent goes out the next time", async (t) => {
  const logged = t.mock.method(console, "error", () => undefined);
  const person = await newPerson(1);
  const { store, state, handOver } = await relayer(t, [person.entry]);
  store.leaveKeys([await keyFrom(5, person.owner)], NOW);
  state.isDown = true;
  await handOver.run();
  assert.equal(logged.mock.callCount(), 1);
  state.isDown = false;
  await handOver.run();
  assert.equal((await keysIn(state.rounds, person.keys)).length, 1);
});

test("a round whose answer got lost goes out again only when the log lacks it long after", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const person = await newPerson(1);
  const { store, state, handOver, nextRound } = await relayer(t, [person.entry]);
  store.leaveKeys([await keyFrom(5, person.owner)], NOW);
  const found = async () => (await keysIn(state.rounds, person.keys)).length;

  state.isAnswerLost = true;
  await handOver.run();
  assert.equal(await found(), 1);
  state.isAnswerLost = false;
  await handOver.run();
  assert.equal(state.rounds.length, 2);
  assert.equal(await found(), 1);
  await nextRound();
  assert.equal(await found(), 1);
  await nextRound();
  assert.equal(await found(), 2);
});

test("a round whose answer got lost never goes out again once the log shows it", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const person = await newPerson(1);
  const log: LogEntry[] = [person.entry];
  const { store, state, handOver, nextRound } = await relayer(t, log);
  store.leaveKeys([await keyFrom(5, person.owner)], NOW);
  state.isAnswerLost = true;
  await handOver.run();
  state.isAnswerLost = false;
  const [sealed] = state.rounds;
  assert(sealed);
  log.push({ kind: "keys", sealed, id: "keys", txHash: "", at: NOW });
  for (let i = 0; i < 4; i += 1) await nextRound();
  assert.equal(state.rounds.length, 5);
  assert.equal((await keysIn(state.rounds, person.keys)).length, 1);
});

test("a log with something missing is reported and read again from the same place", async (t) => {
  const warned = t.mock.method(console, "warn", () => undefined);
  const person = await newPerson(1);
  const { store, state, handOver } = await relayer(t, [person.entry]);
  state.missing = 1;
  await handOver.run();
  assert.equal(warned.mock.callCount(), 1);
  assert.deepEqual(store.position(), LOG_START);
  state.missing = 0;
  await handOver.run();
  assert.equal(state.rounds.length, 1);
});

test("a changed signature stops the reading, because the token has checked the real one", async (t) => {
  const logged = t.mock.method(console, "error", () => undefined);
  const [person, thief] = [await newPerson(1), await newPerson(2)];
  assert(person.entry.kind === "join" && thief.entry.kind === "join");
  const { code } = thief.entry.signed;
  const forged: LogEntry = { ...person.entry, signed: { ...person.entry.signed, code } };
  const { store, state, handOver } = await relayer(t, [forged]);
  store.leaveKeys([await keyFrom(5, person.owner)], NOW);
  await handOver.run();
  assert.equal(logged.mock.callCount(), 1);
  assert.equal(state.rounds.length, 0);
  assert.deepEqual(store.position(), LOG_START);
});

test("text that is not a key is thrown away, and more keys than a round holds wait for the next", async (t) => {
  const person = await newPerson(1);
  const { store, state, handOver, nextRound } = await relayer(t, [person.entry]);
  for (let seed = 10; seed < 19; seed += 1)
    store.leaveKeys([await keyFrom(seed, person.owner)], NOW);
  const { slot } = await keyFrom(5, person.owner);
  store.leaveKeys([{ slot, sealed: "A".repeat(123) }], NOW);
  await handOver.run();
  assert.deepEqual(sizes(state.rounds), [ROUND_BYTES]);
  assert.equal((await keysIn(state.rounds, person.keys)).length, 8);
  await nextRound();
  assert.deepEqual(sizes(state.rounds), [ROUND_BYTES, ROUND_BYTES]);
  assert.equal((await keysIn(state.rounds, person.keys)).length, 9);
});
