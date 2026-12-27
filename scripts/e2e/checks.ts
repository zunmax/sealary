/** What the end-to-end checks share: how each result is counted and shown, and wallets that live in memory. */
import type { Keypair } from "@stellar/stellar-sdk";
import { TESTNET, type MessageSigner } from "@sealary/sdk";
import { keypairSigner, parseContractErrorCode, type Signer } from "stellar-confidential-token-sdk";

let pass = 0;
let fail = 0;

const firstLine = (e: unknown) => String((e as Error)?.message ?? e).split("\n")[0];

export function check(name: string, isOk: boolean, detail?: string): void {
  if (isOk) pass++;
  else fail++;
  console.log(`  ${isOk ? "ok  " : "FAIL"} ${name}${!isOk && detail ? `\n       ${detail}` : ""}`);
}

/** `value`, which the steps after it need; without it the run stops here. */
export function given<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) throw new Error(`${name} is missing`);
  return value;
}

export async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    const out = await fn();
    check(name, true);
    return out;
  } catch (e) {
    check(name, false, firstLine(e));
    throw e;
  }
}

export async function rejects(
  name: string,
  expected: number | RegExp,
  fn: () => Promise<unknown>,
): Promise<void> {
  try {
    await fn();
    check(name, false, "expected a rejection, but it succeeded");
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    const isExpected =
      typeof expected === "number" ? parseContractErrorCode(msg) === expected : expected.test(msg);
    check(name, isExpected, msg.slice(0, 200));
  }
}

export async function throws(name: string, fn: () => unknown): Promise<void> {
  try {
    await fn();
    check(name, false, "expected an error, but it succeeded");
  } catch {
    check(name, true);
  }
}

/** Counts an error that ended the run before its last check. */
export function stopped(e: unknown): void {
  console.error(`\nstopped: ${firstLine(e)}`);
  fail++;
}

/** Shows the count and ends the program, which the threads of the proving library would keep running. */
export function finish(name: string): never {
  console.log(`\n${name}: ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

export const messageSigner =
  (kp: Keypair): MessageSigner =>
  async (message) =>
    kp.signMessage(message);

export const signerOf = (kp: Keypair): Signer => keypairSigner(kp.secret(), TESTNET.passphrase);
