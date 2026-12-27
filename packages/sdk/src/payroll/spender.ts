import type { xdr } from "@stellar/stellar-sdk";
import {
  addressToField,
  buildSpenderTransferWitness,
  dvkFromVkOp,
  encodeSpenderTransferData,
  pointToBytes,
  toBytes32BE,
  type ChainClient,
  type CircuitProver,
  type KeyPair,
  type SpenderTransferWitness,
} from "stellar-confidential-token-sdk";

import { ownAuditor } from "../account/auditor";
import type { AccountSecrets } from "../account/keys";
import { concatBytes, toHex } from "../crypto/encryption";
import { sealPayee, type SalaryTarget } from "../salaries/salary-key";
import type { Deployment, SealaryClient } from "../stellar/network";
import { notedAuditorKey, notedPayeeKeys, type NotedKeys, type PayeeKeys } from "./noted-keys";
import { SALARIES_PER_TRANSACTION, type SalariesProver } from "./salaries-prover";

/** Payments out of an agent's budget sent in one transaction. One payment declares about 135 million of the 400 million
instructions a Stellar transaction may use, so a third would leave no room for the call itself. */
export const BUDGET_PAYMENTS_PER_TRANSACTION = 2;

/** One person to pay: a payroll run names their Stellar address, and an agent's budget their private account. */
export type Payment = { employee: string; amount: bigint };

/** One salary of a run. `hasKey` says whether the person had the company's reading key when the run was made. If not, the
waiting key opens the salary, which the relayer passes on when they join. */
export type RunPayment = Payment & { hasKey: boolean };

/** A salary to pay. `target` was made for it with the ephemeral secret `ephemeral`. */
export type DueSalary = RunPayment & { target: SalaryTarget; ephemeral: bigint };

/** The lock of a salary as the payroll contract lists it, in hex. */
export const lockOf = ({ target }: Pick<DueSalary, "target">): string =>
  toHex(toBytes32BE(target.lock));

/** What a payment is proven against: the delegation's key and salt, and the amount left in it. */
export type Allowance = { dvk: bigint; sigmaA: bigint; v: bigint };

/** The key that hides what the account with `keys` sets aside for the contract `spender`. It is always the same. */
export const delegationKey = ({ vk }: Pick<KeyPair, "vk">, spender: string): bigint =>
  dvkFromVkOp(vk, addressToField(spender));

/** `allowance` as a server gave it. What each payment leaves of it is encrypted with its key, and the server could read that
with a key of its own, so only `key` is accepted. */
export function genuineAllowance<A extends Allowance>(allowance: A, key: bigint): A {
  if (allowance.dvk !== key)
    throw new Error("The server named a false key for the money set aside, so it was not used.");
  return allowance;
}

/** Up to {@link SALARIES_PER_TRANSACTION} salaries as `pay_salaries` of `contracts/token` takes them, and the auditor key
they were proven with, by its id. */
export type ProvenSalaries = {
  /** What locks each of them to its person, in hex ({@link lockOf}). */
  locks: string[];
  data: Uint8Array;
  auditor: { id: number; key: Uint8Array };
};

/** What the token takes for paying `count` salaries, in stroops of private USDC. */
export const salaryFees = ({ salaryFee }: Deployment, count: number): bigint =>
  BigInt(salaryFee) * BigInt(count);

/** Whom a payment is encrypted for, and with which ephemeral secret; without one it gets a random one. */
type Recipient = PayeeKeys & { amount: bigint; ephemeral?: bigint };

function witnessFor(
  keys: KeyPair,
  allowance: Allowance,
  { amount, viewingKey, auditorKey, ephemeral }: Recipient,
  kAudS: KeyPair["Y"],
): SpenderTransferWitness {
  if (allowance.v < amount)
    throw new Error("What is left of the money set aside is less than this payment.");
  return buildSpenderTransferWitness({
    keys,
    allowance,
    amount,
    pvkRecipient: viewingKey,
    kAudR: auditorKey,
    kAudS,
    rE: ephemeral,
  });
}

/** What is left of `allowance` after the payment of `witness`. */
const after = (allowance: Allowance, { next }: SpenderTransferWitness): Allowance => ({
  dvk: allowance.dvk,
  sigmaA: next.sigmaA,
  v: next.v,
});

/** Proves `payments` one by one out of what `owner` set aside for the contract that holds `keys`. Each is proven on the
allowance the one before it leaves, so they only apply in that order. They are encrypted for the keys in `noted` only. */
export async function* provePayments<P extends Payment>(
  client: ChainClient,
  keys: KeyPair,
  owner: string,
  noted: NotedKeys,
  allowance: Allowance,
  payments: P[],
  prover: CircuitProver,
): AsyncGenerator<{ payment: P; proof: xdr.ScVal }, void> {
  const kAudS = await notedAuditorKey(client, owner, noted);
  let left = allowance;
  for (const payment of payments) {
    const { employee, amount } = payment;
    const recipient = { ...(await notedPayeeKeys(client, employee, noted)), amount };
    const witness = witnessFor(keys, left, recipient, kAudS);
    const { proof } = await prover.prove(witness.inputs);
    yield { payment, proof: encodeSpenderTransferData(witness, proof) };
    left = after(left, witness);
  }
}

/** One salary in the order that `SALARY_LENGTH` in `contracts/token` describes. `auditorKey` is the company's own. */
function salaryBytes(
  { employee, target, ephemeral }: DueSalary,
  { payload: p }: SpenderTransferWitness,
  auditorKey: KeyPair["Y"],
): Uint8Array {
  const fields = [p.vTilde, p.sigmaANew, p.vAudR, p.rAudR, p.vAudS, p.aAudS, p.rAudS];
  return concatBytes(
    pointToBytes(target.viewingKey),
    pointToBytes(p.cANew),
    pointToBytes(p.cTransfer),
    toBytes32BE(p.aTildeNew),
    pointToBytes(p.rE),
    ...fields.map(toBytes32BE),
    sealPayee(employee, ephemeral, auditorKey, p.sigmaANew),
  );
}

/** Proves salaries like {@link provePayments}, but with one proof for each transaction. The token takes its fee for all
salaries of a transaction out of the allowance first, so the first of them is proven on what that leaves. */
export async function* proveSalaries(
  client: SealaryClient,
  keys: KeyPair,
  company: AccountSecrets,
  allowance: Allowance,
  salaries: DueSalary[],
  prover: SalariesProver,
): AsyncGenerator<ProvenSalaries, void> {
  const { auditorId, key: auditorKey } = await ownAuditor(client, company);
  let left = allowance;
  for (let from = 0; from < salaries.length; from += SALARIES_PER_TRANSACTION) {
    const group = salaries.slice(from, from + SALARIES_PER_TRANSACTION);
    left = { ...left, v: left.v - salaryFees(client.deployment, group.length) };
    const inputs: SpenderTransferWitness["inputs"][] = [];
    const parts: Uint8Array[] = [];
    for (const salary of group) {
      const { amount, ephemeral, target } = salary;
      const recipient = { amount, ephemeral, viewingKey: target.viewingKey, auditorKey };
      const witness = witnessFor(keys, left, recipient, auditorKey);
      inputs.push(witness.inputs);
      parts.push(salaryBytes(salary, witness, auditorKey));
      left = after(left, witness);
    }
    const proof = await prover.prove(inputs);
    yield {
      locks: group.map(lockOf),
      data: concatBytes(...parts, proof),
      auditor: { id: auditorId, key: pointToBytes(auditorKey) },
    };
  }
}
