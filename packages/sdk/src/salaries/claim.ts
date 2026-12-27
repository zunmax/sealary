import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  addressToField,
  commit,
  fromBytesBE,
  pointCoords,
  pointToBytes,
  toBytes32BE,
  toHex32,
  type CircuitProver,
  type NoirInputs,
  type Signer,
} from "stellar-confidential-token-sdk";
import { z } from "zod";

import { merge, walletActor } from "../account/account";
import { ownAuditor } from "../account/auditor";
import type { AccountCall } from "../account/contract-account";
import { auditorSecret, type AccountSecrets } from "../account/keys";
import {
  joinArgs,
  ownerNumber,
  paymentCodeKeys,
  spentNumber,
  type SignedPaymentCode,
} from "../account/payment-code";
import { concatBytes, fromHex, toHex } from "../crypto/encryption";
import type { History } from "../stellar/events";
import type { SealaryClient } from "../stellar/network";
import { contractStruct, invokeAs, type Actor } from "../stellar/tx";
import { keyFromHex, type Salary } from "./salaries";
import { openSalary, sealedFrom, type OpenedSalary } from "./salary-key";
import {
  LIST_DEPTH,
  SalaryList,
  addressXdr,
  hashAsNumber,
  keyHalves,
  personLeaf,
  salaryOrigin,
  type ListPlace,
} from "./salary-list";
import { LOG_START, readSalaryLog, type LogEntry } from "./salary-log";
import { claimReceipt } from "./salary-receipt";

/** How a person adds a salary to their private account. The proof says that one salary in the token's list is theirs and was
not claimed before. It does not tell which one it is, who they are, or which company paid it. */

/** `TokenError` codes of `contracts/token`. */
export const TOKEN_ERRORS: Record<number, string> = {
  1: "The fee is not valid.",
  2: "One payment can pay 1 to 25 salaries.",
  3: "Only a normal Stellar address, which starts with G, can join.",
  4: "A key in this request is not valid.",
  5: "This person has signed in to Sealary, so their salary stays theirs.",
  6: "The proof for this salary does not hold. Try again.",
  7: "This salary was added before.",
  8: "The list of salaries changed since this was prepared. Try again.",
  9: "It is too early to take this salary back.",
  10: "This salary is no longer in the list.",
  11: "The list of salaries is full.",
  12: "One request can pass on 1 to 50 keys.",
};

/** The token's two lists, as they were after some entry of its log. */
export type ClaimLists = { people: SalaryList; salaries: SalaryList };

/** Builds both lists from all `entries` of the log. */
export async function claimLists(entries: LogEntry[]): Promise<ClaimLists> {
  const people: bigint[] = [];
  const salaries: bigint[] = [];
  for (const entry of entries) {
    if (entry.kind === "salary") salaries[entry.index] = fromBytesBE(entry.leaf);
    if (entry.kind === "return") salaries[entry.index] = 0n;
    /** The last 32 bytes of a code are the owner's number, which is all of it that the token's list holds. */
    if (entry.kind === "join")
      people.push(personLeaf(entry.signed.wallet, fromBytesBE(entry.code.subarray(-32))));
  }
  return { people: await SalaryList.of(people), salaries: await SalaryList.of(salaries) };
}

/** Everything that the proof of one claim is made from. */
type ClaimSubject = {
  token: string;
  secrets: Pick<AccountSecrets, "owner" | "accountRoot" | "address" | "keys">;
  /** The auditor secret of the account that the salary goes to. */
  auditorSecret: bigint;
  lists: ClaimLists;
  salary: Pick<Salary, "company" | "index" | "paidAt">;
  opened: OpenedSalary;
};

/** The index of a place as the circuit reads it: its bits, lowest first. */
const bitsOf = ({ index }: ListPlace): boolean[] =>
  Array.from({ length: LIST_DEPTH }, (_, level) => ((index >> level) & 1) === 1);

/** What the token gets with a claim, besides its proof, and the inputs of `circuits/claim` that prove it. */
export function claimWitness({
  token,
  secrets,
  auditorSecret,
  lists,
  salary,
  opened,
}: ClaimSubject): { fields: Record<string, Uint8Array>; inputs: NoirInputs } {
  const { owner: person, accountRoot, address } = secrets;
  const { owner } = paymentCodeKeys(accountRoot);
  const personPlace = lists.people.find(personLeaf(person, ownerNumber(owner)));
  if (!personPlace) throw new Error("Sealary does not know your wallet yet. Sign in again first.");
  const salaryPlace = lists.salaries.place(salary.index);
  const receipt = claimReceipt(secrets, auditorSecret, opened);
  const paid = pointCoords(commit(opened.amount, opened.blinding));
  const receivedPoint = commit(receipt.received.amount, receipt.received.blinding);
  const received = pointCoords(receivedPoint);
  const tokenNumber = addressToField(token);
  const spent = spentNumber(owner, tokenNumber, salary.index);
  const hex = (numbers: bigint[]) => numbers.map(toHex32);
  const inputs = {
    token: toHex32(tokenNumber),
    people_root: toHex32(lists.people.root),
    salaries_root: toHex32(lists.salaries.root),
    spent: toHex32(spent),
    received_x: toHex32(received.x),
    received_y: toHex32(received.y),
    context: toHex32(hashAsNumber(concatBytes(addressXdr(address), receipt.data))),
    owner_secret: toHex32(owner),
    wallet: hex(keyHalves(person)),
    person_bits: bitsOf(personPlace),
    person_path: hex(personPlace.path),
    paid_x: toHex32(paid.x),
    paid_y: toHex32(paid.y),
    salt: toHex32(opened.salt),
    origin: toHex32(salaryOrigin(salary.company, salary.paidAt)),
    salary_bits: bitsOf(salaryPlace),
    salary_path: hex(salaryPlace.path),
    blinding: toHex32(receipt.change),
  };
  return {
    fields: {
      data: receipt.data,
      people_root: toBytes32BE(lists.people.root),
      received: pointToBytes(receivedPoint),
      salaries_root: toBytes32BE(lists.salaries.root),
      spent: toBytes32BE(spent),
    },
    /** Noir also takes lists, which the SDK's type leaves out. */
    inputs: inputs as Record<string, unknown> as NoirInputs,
  };
}

/** Proves that `salary` goes to the account of `secrets`, which does not have to exist yet, and returns the token's `Claim`
struct. It has to be sent soon, because it is about the lists of now. Nobody can use it for another account. */
export async function proveClaim(
  history: History,
  secrets: AccountSecrets,
  salary: Salary,
  prover: CircuitProver,
): Promise<xdr.ScVal> {
  const { client } = history;
  const { entries, position } = await readSalaryLog(history, LOG_START);
  if (position.missing > 0)
    throw new Error("Sealary could not read all salaries yet. Try again in a minute.");
  const hasAccount = await client.isRegistered(secrets.address);
  const epoch = hasAccount ? (await ownAuditor(client, secrets)).epoch : 0;
  const { fields, inputs } = claimWitness({
    token: client.deployment.token,
    secrets,
    auditorSecret: auditorSecret(secrets.root, epoch),
    lists: await claimLists(entries),
    salary,
    opened: openSalary(keyFromHex(salary.readingKey), sealedFrom(fromHex(salary.sealed))),
  });
  const { proof } = await prover.prove(inputs);
  /** The proof takes a while. Access that was revoked in the meantime must not include this salary. */
  if (hasAccount && (await ownAuditor(client, secrets)).epoch !== epoch)
    return proveClaim(history, secrets, salary, prover);
  const parts = Object.entries({ ...fields, proof });
  return contractStruct(
    Object.fromEntries(parts.map(([name, value]) => [name, xdr.ScVal.scvBytes(value)])),
  );
}

const claimFields = z.object({ spent: z.instanceof(Uint8Array) });

/** The number that `claim` spends, as hex, when it would bring a salary to `account`, which does not have to exist yet;
otherwise `null`. */
export async function claimableNumber(
  client: SealaryClient,
  account: string,
  claim: xdr.ScVal,
): Promise<string | null> {
  const fields = claimFields.safeParse(scValToNative(claim)).data;
  if (!fields) return null;
  const args = [new Address(account).toScVal(), claim];
  const answer = await client.simulate(client.deployment.token, "is_claimable", args);
  return scValToNative(answer) === true ? toHex(fields.spent) : null;
}

/** The call that adds the salary of `claim` to `account`, which has to exist and has to make the call itself. */
export const claimCall = (
  { deployment }: SealaryClient,
  account: string,
  claim: xdr.ScVal,
): AccountCall => ({
  contract: deployment.token,
  method: "claim",
  args: [new Address(account).toScVal(), claim],
});

/** Publishes a payment code on the token, with a network fee that the wallet behind `signer` pays. */
export async function join(
  client: SealaryClient,
  signer: Signer,
  signed: SignedPaymentCode,
): Promise<void> {
  const { token } = client.deployment;
  await invokeAs(client, walletActor(signer), token, "join", joinArgs(signed), "Joining Sealary");
}

/** Adds the salary of `claim` to the spendable balance of `actor`'s account, with network fees that `actor` pays. */
export async function addSalary(
  client: SealaryClient,
  actor: Actor,
  claim: xdr.ScVal,
): Promise<void> {
  const { contract, method, args } = claimCall(client, actor.account, claim);
  await invokeAs(client, actor, contract, method, args, "Adding your salary");
  await merge(client, actor);
}
