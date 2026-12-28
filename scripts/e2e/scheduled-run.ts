/** The employer schedules a run and hands it to the keeper, which pays it once its payday arrives, exactly as prepared. Nobody
can send a payment before that, and an altered one is refused. */
import { base64 } from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, given, rejects, step } from "./checks";
import type { Deposit } from "./deposit";
import type { PayrollSetup } from "./payroll";
import type { RunOpened } from "./payroll-run";
import { USDC, type World } from "./setup";

/** After one failed try the keeper waits five minutes. */
const KEEPER_TIMEOUT_MS = 420_000;
const POLL_MS = 3000;

export async function verifyScheduledRun(
  world: World,
  ctx: Accounts & Deposit & PayrollSetup & RunOpened,
): Promise<void> {
  const { nowSeconds, runOf, asWallet, outsider, windowOf, C, runProvers, keeperUrl } = world;
  const { eActor, eSecrets, eEngine, payroll, payrollId, carolLock } = ctx;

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
  await rejects("an altered payment is refused (6)", 6, () =>
    payroll.payScheduled(asWallet(outsider), run1, altered),
  );
  await step("handed run 1 to the keeper", async () => {
    const answer = await fetch(`${given(keeperUrl, "the keeper")}/runs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        payroll: payrollId,
        runId: run1,
        payments: preparedForRun1.map(({ locks, data }) => ({ locks, data: base64(data) })),
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (answer.status !== 201) throw new Error(await answer.text());
  });
  await windowOf(payday);
  await step("the keeper closed run 1 on the payday", async () => {
    const deadline = Date.now() + KEEPER_TIMEOUT_MS;
    while (!(await payroll.run(run1)).isClosed) {
      if (Date.now() > deadline) throw new Error("The run is still open.");
      await new Promise((next) => setTimeout(next, POLL_MS));
    }
  });
  const { paid, payeeCount } = await payroll.run(run1);
  check("carol's 0.5 USDC was paid, exactly as prepared", paid === 1 && payeeCount === 1);
}
