import {
  stampTimes,
  verifyReceived,
  type History,
  type ProvenPayment,
  type ReceivedProof,
} from "@sealary/sdk";
import {
  generateRecipientKeys,
  newDisclosureRequest,
  recipientKeysFromSecret,
} from "stellar-confidential-token-sdk";
import { verifyError, type PendingRequest } from "./disclosure";
import { disclosureProver } from "./stellar/provers";

/** The open request: its secret stays in this browser so the answer can be opened; each request accepts one proof. */
export const PENDING_REQUEST_KEY = "sealary:disclosure-request";

/** A new request to send to someone, as it is saved in this browser. */
export function newProofRequest(): PendingRequest {
  const keys = generateRecipientKeys();
  return { rR: keys.rR.toString(16), request: newDisclosureRequest(keys) };
}

/** Checks the proof that came back for `pending` against Stellar. */
export async function checkProof(
  history: History,
  pending: PendingRequest,
  proof: ReceivedProof,
): Promise<ProvenPayment> {
  const keys = recipientKeysFromSecret(BigInt(`0x${pending.rR}`));
  const payment = await verifyReceived(
    history,
    proof,
    pending.request,
    keys,
    disclosureProver,
  ).catch((e: unknown) => {
    throw verifyError(e);
  });
  /** Asking for the time of a salary would tell the indexer which one it is. */
  if (payment.at === null) await stampTimes(history, [payment]);
  return payment;
}
