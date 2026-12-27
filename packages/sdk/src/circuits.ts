/** The compiled circuits, one for each kind of proof. Each is passed to a `CircuitProver` with the option `{ zk: true }`, in
Node or a browser. A proof made without it could give away what it proves, and Sealary's verifier refuses it. */
import type { CircuitProver } from "stellar-confidential-token-sdk";
import register from "stellar-confidential-token-sdk/circuits/register.json";
import setSpender from "stellar-confidential-token-sdk/circuits/set_spender.json";
import spenderTransfer from "stellar-confidential-token-sdk/circuits/spender_transfer.json";
import transfer from "stellar-confidential-token-sdk/circuits/transfer.json";
import withdraw from "stellar-confidential-token-sdk/circuits/withdraw.json";
import discloseRecipient from "stellar-confidential-token-sdk/circuits/disclosure/disclose_recipient.json";
import discloseRecipientKey from "stellar-confidential-token-sdk/circuits/disclosure/disclose_recipient.vk.json";

import claim from "./compiled/claim.json";

type Circuit = ConstructorParameters<typeof CircuitProver>[0];

const circuit = (json: { bytecode: string }): Circuit => json as Circuit;

/** Sets up an account or a payroll. */
export const registerCircuit: Circuit = circuit(register);
/** Opens a payroll run. */
export const setSpenderCircuit: Circuit = circuit(setSpender);
/** Pays a salary from a run. */
export const spenderTransferCircuit: Circuit = circuit(spenderTransfer);
/** Sends private USDC. */
export const transferCircuit: Circuit = circuit(transfer);
/** Turns private USDC back into public USDC. */
export const withdrawCircuit: Circuit = circuit(withdraw);

/** Claims a salary without telling which one. Compiled from `circuits/claim` by `pnpm compile-claim`. */
export const claimCircuit: Circuit = circuit(claim);

/** Proves one received payment to someone else. */
export const discloseRecipientCircuit: Circuit = circuit(discloseRecipient);
/** The `pinnedVk` that `verifyDisclosure` checks such a proof against. */
export const discloseRecipientVk: Uint8Array = Uint8Array.from(
  atob(discloseRecipientKey.vkBase64),
  (char) => char.charCodeAt(0),
);
