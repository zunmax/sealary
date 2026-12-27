import { sha256 } from "@noble/hashes/sha2.js";
import {
  DisclosureVerifyError,
  H,
  deriveTransferBlind,
  ecdh,
  fromBytesBE,
  fromHex as numberFromHex,
  isCanonicalFr,
  pointToJson,
  randomScalar,
  scalarMul,
  toBytes32BE,
  type DisclosureRequest,
  type JsonPoint,
  type RecipientKeys,
} from "stellar-confidential-token-sdk";

import { curvePoint } from "../crypto/curve-point";
import { concatBytes, fromHex, toHex, utf8 } from "../crypto/encryption";
import { isSignedBy, signedBy, type MessageSigner } from "../crypto/signed-message";
import { keyFromHex, type Salary } from "../salaries/salaries";
import { amountOf, isAmount, leafOf, openSalary, sealedFrom } from "../salaries/salary-key";
import { LOG_START, readSalaryLog } from "../salaries/salary-log";
import type { History } from "../stellar/events";
import type { SealaryClient } from "../stellar/network";
import type { ProvenPayment } from "./disclosure";

const PROOF_DOMAIN = "sealary/salary-proof/v2";

/** Proves one salary without a circuit: it hands over the secrets that open only this salary, sealed for whoever asked, and
a signature by the person's wallet shows that they sent it. */
export type SalaryProof = {
  /** The event that paid the salary. */
  salary: string;
  /** The Stellar address it was paid to. */
  person: string;
  /** The ephemeral key that `sealed` was hidden with. */
  rDisc: JsonPoint;
  /** The secret that opens the amount and the salt of the lock, hidden, in hex. */
  sealed: string;
  /** Hex, by the wallet `person`. */
  signature: string;
};

/** Hides or shows the secrets for the maker of `request`. Each proof has its own ephemeral key, so its own mask. */
function masked(shared: bigint, request: DisclosureRequest, secrets: Uint8Array): Uint8Array {
  const seed = concatBytes(
    utf8(PROOF_DOMAIN),
    toBytes32BE(shared),
    toBytes32BE(numberFromHex(request.nu)),
  );
  const mask = concatBytes(...[0, 1].map((part) => sha256(concatBytes(seed, Uint8Array.of(part)))));
  return secrets.map((byte, i) => byte ^ (mask[i] ?? 0));
}

const pointBytes = ({ x, y }: JsonPoint): Uint8Array =>
  concatBytes(toBytes32BE(numberFromHex(x)), toBytes32BE(numberFromHex(y)));

/** What the wallet signs. It names the request, so a proof made for one person cannot be passed on as an answer to
another one's request. */
function statement(
  { deployment: { token } }: SealaryClient,
  request: DisclosureRequest,
  { salary, rDisc, sealed }: Pick<SalaryProof, "salary" | "rDisc" | "sealed">,
): string {
  const contents = [pointBytes(request.pR), pointBytes(rDisc), fromHex(sealed)];
  return [
    "Sealary salary proof",
    "",
    "Sign this to show one of your salaries to the person who asked for it. It moves no money, and shows them nothing else.",
    "",
    `Salary: ${salary}`,
    `Request: ${request.nu}`,
    `Contents: ${toHex(sha256(concatBytes(...contents)))}`,
    `Token: ${token}`,
  ].join("\n");
}

/** Proves `salary` of the wallet `person`, which signs the proof, to whoever made `request`. */
export async function proveSalary(
  client: SealaryClient,
  signMessage: MessageSigner,
  person: string,
  { id, sealed, readingKey }: Salary,
  request: DisclosureRequest,
): Promise<SalaryProof> {
  const verifier = curvePoint(pointBytes(request.pR));
  if (!verifier) throw new Error("This request is not valid. Ask for a new one.");
  const { shared, salt } = openSalary(keyFromHex(readingKey), sealedFrom(fromHex(sealed)));
  const secrets = concatBytes(toBytes32BE(shared), toBytes32BE(salt));
  const ephemeral = randomScalar();
  const proof = {
    salary: id,
    person,
    rDisc: pointToJson(scalarMul(ephemeral, H)),
    sealed: toHex(masked(ecdh(ephemeral, verifier), request, secrets)),
  };
  const signature = await signedBy(signMessage, person, statement(client, request, proof));
  return { ...proof, signature: toHex(signature) };
}

/** Checks `proof` against the salary it names, in the token's own log. */
export async function verifySalary(
  history: History,
  proof: SalaryProof,
  request: DisclosureRequest,
  keys: RecipientKeys,
): Promise<ProvenPayment> {
  const { person } = proof;
  const { entries, position } = await readSalaryLog(history, LOG_START);
  if (position.missing > 0)
    throw new Error("Sealary could not read all salaries yet. Try again in a minute.");
  const paid = entries.find(({ id }) => id === proof.salary);
  if (paid?.kind !== "salary")
    throw new DisclosureVerifyError("resolve-event", "The proof names no salary on Stellar.");
  if (!isSignedBy(person, statement(history.client, request, proof), fromHex(proof.signature)))
    throw new DisclosureVerifyError("verify-proof", "The person's wallet did not sign this.");
  const ephemeral = curvePoint(pointBytes(proof.rDisc));
  if (!ephemeral)
    throw new DisclosureVerifyError("verify-proof", "The proof holds a point off the curve.");
  const secrets = masked(ecdh(keys.rR, ephemeral), request, fromHex(proof.sealed));
  const [shared, salt] = [fromBytesBE(secrets.subarray(0, 32)), fromBytesBE(secrets.subarray(32))];
  const sealed = sealedFrom(paid.sealed);
  const amount = isCanonicalFr(shared) ? amountOf(shared, sealed) : null;
  if (amount === null || !isAmount(amount) || !isCanonicalFr(salt))
    throw new DisclosureVerifyError("decrypt", "The secrets do not open the salary.");
  const opened = { amount, salt, blinding: deriveTransferBlind(shared, sealed.sigma) };
  const { company, at: paidAt, txHash } = paid;
  if (leafOf(opened, { company, person, paidAt }) !== fromBytesBE(paid.leaf))
    throw new DisclosureVerifyError("verify-proof", "This salary was not paid to this person.");
  if (entries.some((entry) => entry.kind === "return" && entry.index === paid.index))
    throw new Error("The company took this salary back, because nobody had added it for a year.");
  /** The id of an event starts with its ledger. */
  const ledger = parseInt(paid.id, 10);
  return { amount, payer: company, recipient: person, ledger, txHash, at: paidAt };
}
