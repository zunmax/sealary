import {
  AccountClient,
  accessCheckNumber,
  decodeAccessCode,
  grantAccess,
  listGrants,
  revokeAccess,
  type AgentToolInput,
} from "@sealary/sdk";
import { parseRequest, requestCheckNumber } from "@/lib/disclosure";
import { hasGas } from "@/lib/gas-balance";
import { proofShows, provablePayments, provingStep } from "@/lib/provable-payments";
import {
  WALLET_SIGNS,
  accountantRef,
  cusdc,
  needCreatedAccount,
  paymentRef,
  type AgentApp,
  type Plan,
} from "./app";

/** Throws for an employee without gas, because the relayer does not send this change. */
function needGas({ session, side }: AgentApp): void {
  if (side === "employee" && !hasGas(session.feeBalance))
    throw new Error(
      "This needs gas, and the user has none, because the relayer does not pay for it. Ask them to select Add beside their gas on the Wallet page and to send XLM to its address first.",
    );
}

export async function shareLedger(
  app: AgentApp,
  input: AgentToolInput<"share_ledger">,
): Promise<Plan> {
  const { session } = app;
  needCreatedAccount(session);
  needGas(app);
  const code = input.access_code.trim();
  if (!decodeAccessCode(code))
    throw new Error("This is not an access code. It starts with sealary-access-1.");
  const name = input.name.trim();
  const { client, actor, secrets } = session;
  const grants = await listGrants(client, secrets);
  if (grants.some(({ label }) => label.toLowerCase() === name.toLowerCase()))
    throw new Error("An accountant with this name already has access. Use another name.");
  return {
    title: "Give an accountant access",
    approve: "Give access",
    facts: [
      { label: "Accountant", value: name },
      { label: "Check number", value: accessCheckNumber(code) },
    ],
    note: "Call the accountant and compare the check number with the one on their Shared ledgers page. They can read every amount, name and salary until you revoke access, but never move money.",
    run: async (progress) => {
      progress("Sealing the ledger");
      await grantAccess(client, actor, secrets, code, name);
    },
  };
}

export async function revokeLedgerAccess(
  app: AgentApp,
  input: AgentToolInput<"revoke_ledger_access">,
): Promise<Plan> {
  const { session, company } = app;
  needCreatedAccount(session);
  needGas(app);
  const { client, actor, secrets } = session;
  const wanted = input.name.trim().toLowerCase();
  const grant = (await listGrants(client, secrets)).find(
    ({ code, label }) => accountantRef(secrets, code) === wanted || label.toLowerCase() === wanted,
  );
  if (!grant)
    throw new Error(
      "Nobody with this name or reference has access. Call list_accountants to see who does.",
    );
  return {
    title: "Revoke an accountant",
    approve: "Revoke access",
    facts: [{ label: "Accountant", value: grant.label }],
    note: company.openRun
      ? "They can still read the salaries of the payroll run that is open. To prevent that, cancel the run first and schedule it again after this. They read nothing else that is new, and what they could read before stays readable to them."
      : "They read nothing new from now on. What they could read before stays readable to them.",
    run: async (progress) => {
      progress("Revoking");
      await revokeAccess(client, actor, secrets, grant.code);
    },
  };
}

export async function switchPostQuantum(
  app: AgentApp,
  { on: isOn }: AgentToolInput<"set_post_quantum">,
): Promise<Plan> {
  const { session } = app;
  needCreatedAccount(session);
  needGas(app);
  if (session.isPostQuantum === isOn)
    throw new Error(`Post-quantum protection is already ${isOn ? "on" : "off"}.`);
  return {
    title: `Turn ${isOn ? "on" : "off"} post-quantum protection`,
    approve: isOn ? "Turn on" : "Turn off",
    facts: [],
    note: isOn
      ? "Each transaction then also needs an ML-DSA signature, made to resist quantum computers. It costs a little more."
      : "This weakens the protection of your account. Without it, a future quantum computer could move this money.",
    run: async (progress) => {
      progress(isOn ? "Turning it on" : "Turning it off");
      await new AccountClient(session.client, session.accountId).setPostQuantum(
        session.actor,
        session.secrets.signing,
        isOn,
      );
    },
  };
}

export async function provePayment(
  app: AgentApp,
  input: AgentToolInput<"prove_payment">,
): Promise<Plan> {
  const { session, company } = app;
  const request = parseRequest(input.request);
  if (!request)
    throw new Error(
      'This is not a proof request. Pass it exactly as received. It starts with {"nu".',
    );
  const { salaries } = await app.salaries();
  const payment = provablePayments(session, salaries, company.names).find(
    ({ id }) => id === input.payment || paymentRef(session.secrets, id) === input.payment,
  );
  if (!payment)
    throw new Error(
      "No received payment has this id. Find a salary with list_salaries, and other payments with list_transactions, where their type is received.",
    );
  return {
    title: "Prove a payment",
    approve: "Build proof",
    facts: [
      { label: "Payment", value: payment.title },
      { label: "Amount", value: cusdc(payment.amount) },
      { label: "When", value: payment.when },
      { label: "Check number of the request", value: requestCheckNumber(request) },
    ],
    note: `Compare the check number with the one on the Verify page of the person who asked. ${proofShows(payment)}${payment.needsWallet ? ` ${WALLET_SIGNS}` : ""}`,
    run: async (progress) => {
      progress(provingStep(payment));
      return {
        proof: JSON.stringify(await payment.prove(request)),
        next: "Give this proof to the user to send back.",
      };
    },
  };
}
