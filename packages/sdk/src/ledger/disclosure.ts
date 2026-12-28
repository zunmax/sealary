import {
  DisclosureVerifyError,
  hybridResolveEventRef,
  isDisclosableEvent,
  proveRecipientDisclosure,
  verifyDisclosure,
  type CircuitProver,
  type DisclosureBundle,
  type DisclosureRequest,
  type RecipientKeys,
} from "stellar-confidential-token-sdk";

import type { AccountSecrets } from "../account/keys";
import { salaryNote } from "../salary-event";
import { indexerFor, type History } from "../stellar/events";
import type { Activity } from "./activity";
import { verifySalary, type SalaryProof } from "./salary-proof";

/** A proof of one received payment, for whoever made the request it answers: {@link proveSalary} for a salary, and
{@link proveReceived} for every other payment. */
export type ReceivedProof = DisclosureBundle | SalaryProof;

/** Whether `proof` is about a salary. Only those carry a signature of the wallet. */
export const isSalaryProof = (proof: ReceivedProof): proof is SalaryProof => "signature" in proof;

/** What a proof tells: `payer` sent `amount` to `recipient`. The payer is the account whose money it was, even when a
payroll contract sent it. */
export type ProvenPayment = {
  amount: bigint;
  payer: string;
  recipient: string;
  ledger: number;
  txHash: string;
  /** In Unix seconds; `null` when only the ledger is known. */
  at: number | null;
};

/** The prover of the disclosure circuit, and the key that its proofs are checked with. It is large, so it is loaded only
when a proof needs it. */
export type DisclosureCircuit = { prover: CircuitProver; pinnedVk: Uint8Array };

/** Proves to whoever made `request` that the payment in `entry` paid this account, and how much. They also learn who paid
it, and the address of this private account. */
export async function proveReceived(
  history: History,
  secrets: AccountSecrets,
  entry: Activity,
  request: DisclosureRequest,
  loadCircuit: () => Promise<DisclosureCircuit>,
): Promise<ReceivedProof> {
  if (entry.kind !== "received") throw new Error("Only a received payment can be proven this way.");
  const reference = { ledger: entry.ledger, id: entry.event, txHash: entry.txHash };
  const event = await hybridResolveEventRef(history.client, indexerFor(history), reference);
  if (!event || !isDisclosableEvent(event))
    throw new Error("This payment could not be found on the RPC or the indexer.");
  const { prover } = await loadCircuit();
  return proveRecipientDisclosure({ keys: secrets.keys, event, request, prover });
}

/** Checks `proof` against Stellar and the `request` it has to answer, which was made with `keys`. Throws the SDK's
`DisclosureVerifyError` when it proves nothing. */
export async function verifyReceived(
  history: History,
  proof: ReceivedProof,
  request: DisclosureRequest,
  keys: RecipientKeys,
  loadCircuit: () => Promise<DisclosureCircuit>,
): Promise<ProvenPayment> {
  if (isSalaryProof(proof)) return verifySalary(history, proof, request, keys);
  const { event, amount, disclosingAccount } = await verifyDisclosure({
    client: history.client,
    bundle: proof,
    request,
    keys,
    indexer: indexerFor(history),
    ...(await loadCircuit()),
  });
  /** The token does not check the amount that someone writes on a salary they claim, only the amount that was paid. */
  if (event.type === "spender_transfer" && salaryNote(event))
    throw new DisclosureVerifyError("resolve-event", "A salary needs a proof of its own.");
  const { from: payer, ledger, txHash } = event;
  return { amount, payer, recipient: disclosingAccount, ledger, txHash, at: null };
}
