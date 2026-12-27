import {
  H,
  commit,
  deriveTransferBlind,
  ecdh,
  encryptAmount,
  fpAdd,
  frAdd,
  frSub,
  fromBytesBE,
  isCanonicalFr,
  pointToBytes,
  poseidonWithDomain,
  randomScalar,
  scalarMul,
  toBytes32BE,
  Fp,
  type SpenderTransferEvent,
} from "stellar-confidential-token-sdk";

import type { AccountSecrets } from "../account/keys";
import { concatBytes } from "../crypto/encryption";
import { amountOf, isAmount, maskedNote, sealedAmount, type SealedAmount } from "./salary-key";

/** What an account reads of a salary that comes out of the list: when its owner claims it, or when a company takes it back.
Whoever takes it out writes this for their own account, and the token publishes it. */

const RECEIPT_DOMAIN = "sealary/salary-receipt/v1";

/** What the masks of a salary that was taken back are for. The token library's own numbers are below 100. */
const RETURNED_AMOUNT = 1010n;
const RETURNED_BLINDING = 1011n;

/** An amount and the blinding of its commitment. */
type Opening = { amount: bigint; blinding: bigint };

/** The bytes of a receipt as `contracts/token` takes them: the hidden amount, and a note for the account's auditor. */
const receiptBytes = (
  { rE, vTilde, sigma }: SealedAmount,
  shared: bigint,
  auditorSecret: bigint,
): Uint8Array =>
  concatBytes(
    pointToBytes(rE),
    toBytes32BE(vTilde),
    toBytes32BE(sigma),
    maskedNote(RECEIPT_DOMAIN, ecdh(auditorSecret, rE), sigma, toBytes32BE(shared)),
  );

/** The receipt of a claimed salary, which reads like any payment to the account. `change` is the number that turns the
blinding of the paid commitment into the one that such a payment has. */
export function claimReceipt(
  { keys }: Pick<AccountSecrets, "keys">,
  auditorSecret: bigint,
  { amount, blinding }: Opening,
): { data: Uint8Array; change: bigint; received: Opening } {
  for (;;) {
    const [ephemeral, sigma] = [randomScalar(), randomScalar()];
    const shared = ecdh(ephemeral, keys.PVK);
    const received = { amount, blinding: deriveTransferBlind(shared, sigma) };
    const change = fpAdd(received.blinding, Fp.neg(blinding));
    /** The circuit cannot take the few numbers between its own field and that of the curve. */
    if (!isCanonicalFr(change)) continue;
    const sealed = {
      rE: scalarMul(ephemeral, H),
      vTilde: encryptAmount(amount, shared, sigma),
      sigma,
    };
    return { data: receiptBytes(sealed, shared, auditorSecret), change, received };
  }
}

/** The receipt of a salary that a company takes back. Its commitment stays the one that was paid, so the blinding, which
follows from the salt in every other payment, is hidden in the place of the salt. */
export function returnReceipt(
  { keys }: Pick<AccountSecrets, "keys">,
  auditorSecret: bigint,
  { amount, blinding }: Opening,
): Uint8Array {
  const ephemeral = randomScalar();
  const shared = ecdh(ephemeral, keys.PVK);
  const sealed = {
    rE: scalarMul(ephemeral, H),
    vTilde: frAdd(amount, poseidonWithDomain(RETURNED_AMOUNT, [shared])),
    sigma: frAdd(blinding, poseidonWithDomain(RETURNED_BLINDING, [shared])),
  };
  return receiptBytes(sealed, shared, auditorSecret);
}

/** Opens a {@link returnReceipt} with the secret of its ephemeral key. The amount of any other payment comes out random. */
export const openReturned = (
  shared: bigint,
  { vTilde, sigma }: Pick<SealedAmount, "vTilde" | "sigma">,
): Opening => ({
  amount: frSub(vTilde, poseidonWithDomain(RETURNED_AMOUNT, [shared])),
  blinding: frSub(sigma, poseidonWithDomain(RETURNED_BLINDING, [shared])),
});

/** The amount in the event of either receipt, read from its `note` with an auditor secret of the account it is for. Throws
when the token added another amount to the balance than the account wrote down. */
export function auditReceipt(
  note: Uint8Array,
  auditorSecret: bigint,
  ev: SpenderTransferEvent,
): bigint {
  const sealed = sealedAmount(ev);
  const secret = ecdh(auditorSecret, sealed.rE);
  const shared = fromBytesBE(maskedNote(RECEIPT_DOMAIN, secret, sealed.sigma, note));
  /** With a wrong key this is random and often too large for the hash, which also makes it too large for an amount. */
  if (!isCanonicalFr(shared)) return shared;
  const claimed = amountOf(shared, sealed);
  const { amount, blinding } = isAmount(claimed)
    ? { amount: claimed, blinding: deriveTransferBlind(shared, sealed.sigma) }
    : openReturned(shared, sealed);
  if (!isAmount(amount)) return amount;
  const { x, y } = commit(amount, blinding).toAffine();
  /** Where `salary-event.ts` puts the commitment. */
  if (x !== ev.vAudS || y !== ev.aAudS)
    throw new Error("This account wrote down a false amount for a salary it received.");
  return amount;
}
