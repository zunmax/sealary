/** The fee wallet deploys the payroll contract at its predicted address and registers it with the token. */
import {
  AccountClient,
  PayrollClient,
  TESTNET,
  contractExists,
  deployPayroll,
  payrollAddress,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, step } from "./checks";
import type { World } from "./setup";

export type PayrollSetup = Awaited<ReturnType<typeof deployPayrollContract>>;

export async function deployPayrollContract(world: World, ctx: Accounts) {
  const { client, token, provers, A } = world;
  const { fees, eActor, eSecrets, AC, EC } = ctx;

  console.log("\npayroll contract:");
  const predicted = payrollAddress(fees.publicKey(), token, TESTNET.passphrase);
  check("payroll address is known before deploy", !(await contractExists(client, predicted)));
  const payrollId = await step(
    "the fee wallet deployed the payroll, registered in the same transaction",
    () => deployPayroll(client, eActor.signer, eSecrets, provers.register),
  );
  check("deployed at the predicted address", payrollId === predicted);
  const payroll = new PayrollClient(client, payrollId);
  check("token knows the payroll", await client.isRegistered(payrollId));

  const [aliceNames, employerNames] = await Promise.all(
    [AC, EC].map((account) => new AccountClient(client, account).feeWallet()),
  );
  check(
    "each account names the wallet that pays its fees",
    aliceNames === A && employerNames === fees.publicKey(),
  );

  return { payrollId, payroll };
}
