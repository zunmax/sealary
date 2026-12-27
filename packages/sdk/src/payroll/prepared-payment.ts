import { scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  G,
  pointToBytes,
  scalarMul,
  toBytes32BE,
  type OnChainDelegation,
} from "stellar-confidential-token-sdk";
import { z } from "zod";

import { auditorIdOf } from "../account/auditor";
import { curvePoint } from "../crypto/curve-point";
import { concatBytes, fromHex, toHex } from "../crypto/encryption";
import type { SealaryClient } from "../stellar/network";
import { contractStruct } from "../stellar/tx";
import { salaryFees, type ProvenSalaries } from "./spender";

/** Salaries of a scheduled run that were proven in advance, as `pay_scheduled` of `contracts/payroll` takes them: written by
the company, and checked by whoever sends them later. */

/** Up to `SALARIES_PER_TRANSACTION` salaries ready to submit on their payday: `data` is the XDR of the contract's
`PreparedPayment`, whose hash the run was opened with, and `locks` are the payees it pays, in hex. */
export type PreparedPayment = { locks: string[]; data: Uint8Array };

const bytes = (b: Uint8Array): xdr.ScVal => xdr.ScVal.scvBytes(b);
const vec = (items: xdr.ScVal[]): xdr.ScVal => xdr.ScVal.scvVec(items);

/** The contract's `PreparedPayment` struct as XDR. */
export function preparedPayment({ locks, data, auditor }: ProvenSalaries): PreparedPayment {
  const struct = contractStruct({
    data: bytes(data),
    keys: vec([vec([xdr.ScVal.scvU32(auditor.id), bytes(auditor.key)])]),
    locks: vec(locks.map((lock) => bytes(fromHex(lock)))),
  });
  return { locks, data: struct.toXdr() };
}

const binary = z.instanceof(Uint8Array);
const preparedFields = z.object({
  data: binary,
  keys: z.array(z.tuple([z.number(), binary])),
  locks: z.array(binary),
});

/** The fields of the struct in `data`; `null` when it is something else. */
function structIn(data: Uint8Array): z.infer<typeof preparedFields> | null {
  try {
    return preparedFields.parse(scValToNative(xdr.ScVal.fromXdr(data)));
  } catch {
    return null;
  }
}

/** `SALARY_LENGTH` in `contracts/token`, which also names the ranges that {@link publicInputs} reads. */
const SALARY_BYTES = 544;

/** What is set aside: its commitment and salt, as bytes. */
type Escrow = { commitment: Uint8Array; salt: Uint8Array };

/** The numbers that the proof for `salaries` is about, in the order of `pay_salaries` in `contracts/token`, and what these
salaries leave of `escrow`. */
function publicInputs(
  salaries: Uint8Array,
  escrow: Escrow,
  payrollKey: Uint8Array,
  auditorKey: Uint8Array,
): { inputs: Uint8Array; left: Escrow } {
  const parts: Uint8Array[] = [];
  let left = escrow;
  for (let at = 0; at < salaries.length; at += SALARY_BYTES) {
    const range = (from: number, to: number) => salaries.subarray(at + from, at + to);
    parts.push(left.commitment, left.salt, payrollKey, range(0, 64), auditorKey, auditorKey);
    parts.push(range(64, 192), range(224, 320), range(192, 224), range(320, 512));
    left = { commitment: range(64, 128), salt: range(320, 352) };
  }
  return { inputs: concatBytes(...parts), left };
}

/** Whether the token will accept `payments` of the payroll `payroll` one after another. The verifier contract checks each
proof against what the payments before it leave of `delegation`, the money that `company` set aside. */
export async function areProven(
  client: SealaryClient,
  {
    company,
    payroll,
    delegation,
  }: Record<"company" | "payroll", string> & {
    delegation: OnChainDelegation;
  },
  payments: PreparedPayment[],
): Promise<boolean> {
  const [auditorId, account] = await Promise.all([
    auditorIdOf(client, company),
    client.confidentialBalance(payroll),
  ]);
  if (!account) return false;
  const payrollKey = pointToBytes(account.spendingKey);
  let escrow: Escrow = {
    commitment: pointToBytes(delegation.allowanceCommitment),
    salt: toBytes32BE(delegation.allowanceSalt),
  };
  for (const { locks, data } of payments) {
    const struct = structIn(data);
    /** The registry reads every key listed at the cost of whoever sends the payment, so no others may be in there. */
    const [auditor, ...others] = struct?.keys ?? [];
    const auditorKey = auditor?.[0] === auditorId && others.length === 0 ? auditor[1] : null;
    const before = curvePoint(escrow.commitment);
    const length = locks.length * SALARY_BYTES;
    if (!struct || !auditorKey || !before || struct.locks.map(toHex).join() !== locks.join())
      return false;
    if (struct.data.length <= length) return false;
    /** The token takes its fee for the whole payment before it pays the first salary. */
    const fee = scalarMul(salaryFees(client.deployment, locks.length), G);
    const { inputs, left } = publicInputs(
      struct.data.subarray(0, length),
      { ...escrow, commitment: pointToBytes(before.subtract(fee)) },
      payrollKey,
      auditorKey,
    );
    const isProven = await client.simulate(client.deployment.verifier, "verify_salaries", [
      xdr.ScVal.scvU32(locks.length),
      bytes(inputs),
      bytes(struct.data.subarray(length)),
    ]);
    if (scValToNative(isProven) !== true) return false;
    escrow = left;
  }
  return true;
}
