/** The employer schedules a run that a stranger can settle once its payday arrives, exactly as prepared; the keeper can tell
beforehand whether a payment will go through, and an altered one is refused. */
import type { Accounts } from "./accounts";
import { check, given, rejects, step } from "./checks";
import type { Deposit } from "./deposit";
import type { PayrollSetup } from "./payroll";
import type { RunOpened } from "./payroll-run";
import { USDC, type World } from "./setup";

export async function verifyScheduledRun(
  world: World,
  ctx: Accounts & Deposit & PayrollSetup & RunOpened,
): Promise<void> {
  const { nowSeconds, runOf, asWallet, outsider, windowOf, C, runProvers } = world;
  const { eActor, eSecrets, eEngine, payroll, carolLock } = ctx;

  console.log("\nscheduled run:");
  const payday = nowSeconds() + 120;
  const scheduledRun = runOf(payday, [{ employee: C, amount: USDC(0.5), hasKey: true }]);
  const { runId: run1, prepared: preparedForRun1 } = await step(
    "scheduled run 1 to pay carol in two minutes",
    () => payroll.scheduleRun(eActor, eSecrets, eEngine, scheduledRun, runProvers),
  );
  const prepared = given(preparedForRun1[0], "the prepared payment");
  check(
    "the lock of carol's salary is another one than in run 0",
    prepared.locks.length === 1 && prepared.locks[0] !== carolLock,
  );
  check(
    "the chain holds the hash of the prepared payment",
    preparedForRun1.length === 1 && (await payroll.schedule(run1))?.length === 1,
  );
  /** Byte 100 is inside carol's encrypted salary, which follows 32 bytes of XDR headers. */
  const altered = {
    ...prepared,
    data: prepared.data.map((byte, i) => (i === 100 ? byte ^ 1 : byte)),
  };
  check("the keeper can tell that it will be paid", await payroll.canPay([prepared]));
  check("and that an altered one will not", !(await payroll.canPay([altered])));
  await rejects("nobody can send it before the payday (4)", 4, () =>
    payroll.payScheduled(asWallet(outsider), run1, prepared),
  );
  await windowOf(payday);
  await rejects("an altered payment is refused (6)", 6, () =>
    payroll.payScheduled(asWallet(outsider), run1, altered),
  );
  await step("a stranger sent carol's 0.5 USDC, exactly as prepared", () =>
    payroll.payScheduled(asWallet(outsider), run1, prepared),
  );
  check("its last payment closed run 1", (await payroll.run(run1)).isClosed);
}
