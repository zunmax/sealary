/** Carol, whose wallet never existed on Stellar, claims her paid salary, gets an account from the relayer, and sends part of
it on privately for free; her own wallet stays unfunded throughout. */
import {
  actorFor,
  emptySalaryLog,
  relaySalary,
  relayTransfer,
  syncSalaries,
  walletBalances,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, signerOf, step } from "./checks";
import type { Deposit } from "./deposit";
import { USDC, type World } from "./setup";

export async function verifyOfflineWallet(world: World, ctx: Accounts & Deposit): Promise<void> {
  const { history, claimOf, createViaRelayer, client, relayerUrl, carol, provers, C } = world;
  const { cSecrets, AC, cEngine } = ctx;

  console.log("\na wallet that does not exist on Stellar:");
  const carolFound = await syncSalaries(history, cSecrets, emptySalaryLog());
  check(
    "carol's browser finds only the salary that was paid, not the cancelled one",
    carolFound.salaries.map(({ amount }) => amount).join() === `${USDC(0.5)}`,
  );
  const carolClaim = await claimOf(cSecrets, carolFound);
  await createViaRelayer("carol's account", cSecrets, carolClaim);
  const relayedCarol = {
    client,
    relayerUrl,
    actor: await actorFor(client, signerOf(carol), cSecrets),
    secrets: cSecrets,
    engine: cEngine,
  };
  await step("the relayer added her salary", () => relaySalary(relayedCarol, carolClaim));
  await step("it sent alice's account 0.2 USDC of it privately for free", () =>
    relayTransfer(relayedCarol, AC, USDC(0.2), true, provers.transfer),
  );
  check("carol keeps 0.3 USDC", (await cEngine.sync()).spendable.v === USDC(0.3));
  check(
    "her own wallet still does not exist on Stellar",
    !(await walletBalances(client, C)).isFunded,
  );
}
