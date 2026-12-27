/** Alice proves her salary and bob proves a private payment to a landlord, who checks each against Stellar; a proof answers
only the request it was made for and cannot be passed off by someone else. */
import {
  CircuitProver,
  generateRecipientKeys,
  newDisclosureRequest,
} from "stellar-confidential-token-sdk";
import {
  isSalaryProof,
  proveReceived,
  proveSalary,
  verifyReceived,
  type DisclosureCircuit,
} from "@sealary/sdk";
import { discloseRecipientCircuit, discloseRecipientVk } from "@sealary/sdk/circuits";
import type { Accounts } from "./accounts";
import type { ActivityHistory } from "./activity";
import { check, given, messageSigner, step, throws } from "./checks";
import type { Salaries } from "./salaries";
import { USDC, type World } from "./setup";

export async function verifyPaymentProofs(
  world: World,
  ctx: Accounts & Salaries & ActivityHistory,
): Promise<void> {
  const { client, history, alice, A, B } = world;
  const { EC, BC, bSecrets, aliceFound, bLog } = ctx;

  console.log("\nproofs of one payment:");
  const discloser = new CircuitProver(discloseRecipientCircuit, { zk: true });
  const circuit = (): Promise<DisclosureCircuit> =>
    Promise.resolve({ prover: discloser, pinnedVk: discloseRecipientVk });
  const noCircuit = () => Promise.reject(new Error("A salary is proven without a circuit."));
  /** What the other side has after `value` travelled as JSON. */
  const received = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  try {
    const landlord = generateRecipientKeys();
    const request = newDisclosureRequest(landlord);
    const other = newDisclosureRequest(landlord);
    const salary = given(aliceFound.salaries[0], "alice's salary");
    const salaryProof = await step("alice proved her salary to a landlord, with no circuit", () =>
      proveSalary(client, messageSigner(alice), A, salary, received(request)),
    );
    const verified = await step("the landlord checked it against Stellar", () =>
      verifyReceived(history, received(salaryProof), request, landlord, noCircuit),
    );
    check(
      "the landlord learns exactly that payment",
      isSalaryProof(salaryProof) &&
        verified.amount === USDC(3) &&
        verified.recipient === A &&
        verified.payer === EC,
    );
    await throws("the same proof does not answer a different request", () =>
      verifyReceived(history, salaryProof, other, landlord, noCircuit),
    );
    await throws("bob cannot pass it off as his", () =>
      verifyReceived(history, { ...salaryProof, person: B }, request, landlord, noCircuit),
    );
    const payment = given(
      bLog.entries.find((a) => a.kind === "received"),
      "the payment to bob",
    );
    const paymentProof = await step("bob proved a payment that was no salary", () =>
      proveReceived(history, bSecrets, payment, received(request), circuit),
    );
    const paid = await step("the landlord checked that proof too", () =>
      verifyReceived(history, received(paymentProof), request, landlord, circuit),
    );
    check(
      "it tells that the employer sent bob's account 2 USDC",
      !isSalaryProof(paymentProof) &&
        paid.amount === USDC(2) &&
        paid.recipient === BC &&
        paid.payer === EC,
    );
    await throws("it does not answer a different request either", () =>
      verifyReceived(history, paymentProof, other, landlord, circuit),
    );
  } finally {
    await discloser.destroy();
  }
}
