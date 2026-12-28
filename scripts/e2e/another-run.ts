/** A second run pays alice, carol and the outsider in one call; alice's browser continues where it stopped and finds one more
salary, and the key the relayer had opens her first salary but not the later one. */
import { openWaitingKey, relaySalary, syncSalaries, waitingPlace } from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, given, rejects, step } from "./checks";
import type { Deposit } from "./deposit";
import type { Joined } from "./joining";
import type { PayrollSetup } from "./payroll";
import type { RunOpened } from "./payroll-run";
import type { Salaries } from "./salaries";
import { USDC, type World } from "./setup";

export async function verifyAnotherRun(
  world: World,
  ctx: Accounts & Deposit & PayrollSetup & RunOpened & Joined & Salaries,
): Promise<void> {
  const { runOf, nowSeconds, claimOf, client, relayerUrl, history, token } = world;
  const { A, C, X, runProvers } = world;
  const { eActor, eSecrets, eEngine, payroll, aSecrets, aActor, aEngine } = ctx;
  const { leftKeys, linkKey } = ctx;

  console.log("\nanother run:");
  const nextRun = runOf(nowSeconds() - 600, [
    { employee: A, amount: USDC(1), hasKey: true },
    { employee: C, amount: USDC(1), hasKey: true },
    { employee: X, amount: USDC(0.5), hasKey: false },
  ]);
  await rejects(
    "a run that was planned before the last one opened is refused",
    /Another run was opened/,
    () => payroll.payNow(eActor, eSecrets, eEngine, { ...nextRun, runId: 1 }, runProvers),
  );
  const run2 = await step("employer paid alice, carol and the outsider with one call", () =>
    payroll.payNow(eActor, eSecrets, eEngine, nextRun, runProvers),
  );
  check("the last payment closed run 2", (await payroll.run(run2)).isClosed);
  check("nothing is left in escrow", !(await payroll.escrow(eSecrets)));
  const aliceFound = await syncSalaries(history, aSecrets, ctx.aliceFound);
  check(
    "alice's browser continues where it stopped and finds one more salary",
    aliceFound.salaries.length === 2 &&
      aliceFound.salaries.filter(({ added }) => added === null).length === 1,
  );
  const atRelayer = given(
    await openWaitingKey(await waitingPlace(token, A), given(leftKeys[0], "alice's key").sealed),
    "the key that the relayer had",
  );
  check(
    "the key that the relayer had opens her first salary, and not the later one",
    aliceFound.salaries.map(({ readingKey }) => BigInt(`0x${readingKey}`)).join() ===
      [atRelayer.readingKey, linkKey.readingKey].join(),
  );
  const nextClaim = await claimOf(aSecrets, aliceFound);
  await step("the relayer added it, and what carol had sent", () =>
    relaySalary({ client, relayerUrl, actor: aActor }, nextClaim),
  );
  const alice3 = await aEngine.sync();
  check(
    "alice has 3.2 USDC to spend: 2 kept, 0.2 from carol and 1 of salary",
    alice3.spendable.v === USDC(3.2) && alice3.receiving.v === 0n,
    `got ${alice3.spendable.v}`,
  );
}
