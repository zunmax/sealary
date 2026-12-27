/** Bob spends his five free transactions through the relayer, then pays its 0.2 USDC fee for each further one; the treasury
collects the fees, his history records every transfer, and his own wallet never pays anything. */
import {
  DEPLOYMENT,
  RELAY_FEE,
  RelayedActivity,
  contractBalances,
  relayTransfer,
  relayUnshield,
  relayUsdc,
  walletBalances,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, rejects, step } from "./checks";
import type { Deposit } from "./deposit";
import type { Salaries } from "./salaries";
import { USDC, type World } from "./setup";

export async function verifyRelayer(
  world: World,
  ctx: Accounts & Deposit & Salaries,
): Promise<void> {
  const { client, history, provers, A, B } = world;
  const { relayedBob, bobFree, bEngine, aEngine, AC, BC, bobXlm } = ctx;

  console.log("\nrelayer:");
  /** Bob has 1.5 USDC to spend, 2 that he never merged and 5 free transactions, and his wallet pays for nothing here. */
  const { treasury } = DEPLOYMENT;
  const publicOf = async (account: string) => (await contractBalances(client, account)).USDC;
  await step("the relayer sent alice 0.5 USDC privately for free", () =>
    relayTransfer(relayedBob, AC, USDC(0.5), true, provers.transfer),
  );
  const bobPrivate = await bEngine.sync();
  check(
    "bob keeps 1 USDC private, and the 2 that did not have to be merged for it",
    bobPrivate.spendable.v === USDC(1) && bobPrivate.receiving.v === USDC(2),
  );
  await step("it unshielded 1 USDC for free", () =>
    relayUnshield(relayedBob, USDC(1), true, provers.withdraw),
  );
  check("all of it stays in his Sealary account", (await publicOf(BC)) === USDC(1));
  for (let left = await bobFree(); left > 0; left--)
    await step(`it sent 0.1 of it to alice's wallet for free, with ${left} left`, () =>
      relayUsdc(relayedBob, A, USDC(0.1), true),
    );
  check(
    "0.7 USDC is left, and no free transaction",
    (await publicOf(BC)) === USDC(0.7) && (await bobFree()) === 0,
  );
  await rejects("a sixth free one is refused", /no free transactions left/, () =>
    relayUsdc(relayedBob, A, USDC(0.1), true),
  );
  await rejects("and so is a private one", /no free transactions left/, () =>
    relayTransfer(relayedBob, AC, USDC(0.5), true, provers.transfer),
  );

  const treasuryBefore = (await walletBalances(client, treasury)).usdc;
  await step("the relayer merged bob's money and sent alice 0.5 USDC of it for its fee", () =>
    relayTransfer(relayedBob, AC, USDC(0.5), false, provers.transfer),
  );
  check("alice has 1 USDC incoming", (await aEngine.sync()).receiving.v === USDC(1));
  check(
    "bob keeps 1.3 USDC private after the 0.2 USDC fee",
    (await bEngine.sync()).spendable.v === USDC(1.5) - RELAY_FEE,
  );
  await step("the relayer unshielded 1 USDC for its fee", () =>
    relayUnshield(relayedBob, USDC(1), false, provers.withdraw),
  );
  check("0.8 of it stays in his account", (await publicOf(BC)) === USDC(1.7) - RELAY_FEE);
  await step("the relayer sent 0.5 to alice's wallet for its fee", () =>
    relayUsdc(relayedBob, A, USDC(0.5), false),
  );
  check("0.8 USDC is left in his account", (await publicOf(BC)) === USDC(1.2) - 2n * RELAY_FEE);
  check(
    "the treasury got the last two fees at once",
    (await walletBalances(client, treasury)).usdc >= treasuryBefore + 2n * RELAY_FEE,
  );
  const relayedLog = new RelayedActivity(history, BC);
  const publicTotal = async () =>
    (await relayedLog.read()).reduce(
      (sum, { kind, amount }) => (kind === "sent" ? sum - amount : sum + amount),
      0n,
    );
  /** Horizon, which has the amounts, is a few seconds behind. */
  for (let i = 0; i < 20 && (await publicTotal()) !== USDC(0.8); i++)
    await new Promise((r) => setTimeout(r, 1500));
  check("his history has all of them, also the free ones", (await publicTotal()) === USDC(0.8));
  check("bob's wallet never paid anything", (await walletBalances(client, B)).xlm === bobXlm);
}
