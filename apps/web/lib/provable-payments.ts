import { proveReceived, proveSalary, type ReceivedProof, type Salary } from "@sealary/sdk";
import type { DisclosureRequest } from "stellar-confidential-token-sdk";
import { describeActivity } from "./activity-view";
import { addressLabel, formatDateTime } from "./format";
import { disclosureProver } from "./stellar/provers";
import type { ReadySession } from "./stellar/session";
import { walletMessageSigner } from "./stellar/wallet";

/** A payment that its receiver can prove to somebody. */
export type ProvablePayment = {
  id: string;
  title: string;
  /** In stroops. */
  amount: bigint;
  at: number | null;
  /** When it was paid, in words. */
  when: string;
  /** Whether the connected wallet has to sign the proof, as the one that a salary was paid to. */
  needsWallet: boolean;
  /** Builds the proof that answers `request`. */
  prove(request: DisclosureRequest): Promise<ReceivedProof>;
};

/** Everything that a proof can show about this session's owner, newest first: their `salaries`, even those that they have
not added yet, and what others sent to their Sealary account. `names` maps addresses to labels the user knows. */
export function provablePayments(
  {
    client,
    history,
    address,
    secrets,
    activity,
  }: Pick<ReadySession, "client" | "history" | "address" | "secrets" | "activity">,
  salaries: Salary[],
  names: Record<string, string> = {},
): ProvablePayment[] {
  const paid = salaries.map((salary): ProvablePayment => ({
    id: salary.id,
    title: `Salary from ${addressLabel(salary.company, names)}`,
    amount: salary.amount,
    at: salary.paidAt,
    when: formatDateTime(salary.paidAt),
    needsWallet: true,
    prove: (request) => proveSalary(client, walletMessageSigner(address), address, salary, request),
  }));
  const received = activity
    .filter(({ kind }) => kind === "received")
    .map((payment): ProvablePayment => ({
      id: payment.id,
      title: describeActivity(payment, names),
      amount: payment.amount,
      at: payment.at,
      when: payment.at ? formatDateTime(payment.at) : `Ledger ${payment.ledger}`,
      needsWallet: false,
      prove: (request) => proveReceived(history, secrets, payment, request, disclosureProver),
    }));
  return [...paid, ...received].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

/** What to say while the proof of `payment` is built. */
export const provingStep = ({ needsWallet }: ProvablePayment): string =>
  needsWallet ? "Check your wallet" : "Building the proof";

/** What the person who gets the proof of `payment` learns. */
export const proofShows = ({ needsWallet }: Pick<ProvablePayment, "needsWallet">): string =>
  needsWallet
    ? "The proof shows this payment, its amount, who paid it and the address of your wallet, and no other payment."
    : "The proof shows this payment, its amount, who paid it and the address of your private account. With that address, anyone can see when money moves in or out of the account, and how much of it you turn into public USDC.";
