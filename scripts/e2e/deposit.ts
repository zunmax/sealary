/** The employer moves 20 public USDC into the private account and merges it, paying the network fees from the fee wallet. */
import { DEPLOYMENT, deposit, depositFee, depositFor, merge, walletBalances } from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, rejects, signerOf, step } from "./checks";
import { USDC, type World } from "./setup";

export type Deposit = Awaited<ReturnType<typeof makeDeposit>>;

export async function makeDeposit(world: World, ctx: Accounts) {
  const { client, employer, E, engineFor } = world;
  const { eSecrets, aSecrets, bSecrets, cSecrets, EC, eActor, eClassic, approvals } = ctx;

  console.log("\ndeposit:");
  const eEngine = engineFor(eSecrets);
  const aEngine = engineFor(aSecrets);
  const bEngine = engineFor(bSecrets);
  const cEngine = engineFor(cSecrets);
  const firstDeposit = depositFor(DEPLOYMENT, USDC(20), 0n);
  check(
    "a deposit that leaves 20 USDC pays 0.25%",
    firstDeposit - depositFee(DEPLOYMENT, firstDeposit, 0n) === USDC(20),
  );
  await step("employer deposited it from the wallet into the account", () =>
    deposit(client, signerOf(employer), EC, firstDeposit),
  );
  await rejects("Ed25519 alone cannot move funds while post-quantum is on", /Error\(Auth/, () =>
    merge(client, eClassic),
  );
  await step("employer merged with the hybrid signature", () => merge(client, eActor));
  check(
    "the employer's wallet approved once for all this, to send its fee wallet gas",
    approvals.count === 1,
    `${approvals.count} approvals`,
  );
  const e0 = await eEngine.sync();
  check(
    "employer private balance is 20 USDC",
    e0.spendable.v === USDC(20),
    `got ${e0.spendable.v}`,
  );
  check(
    "the wallet's public USDC dropped by the deposit and its fee, and no more",
    (await walletBalances(client, E)).usdc === USDC(1000) - firstDeposit,
  );

  return { eEngine, aEngine, bEngine, cEngine };
}
