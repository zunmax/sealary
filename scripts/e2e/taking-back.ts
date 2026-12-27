/** The company cannot take back a salary once its employee has joined, and one for someone who never joined has to wait a
year before it can be reclaimed. */
import { syncActivity, takeBackSalary } from "@sealary/sdk";
import type { Accounts } from "./accounts";
import type { ActivityHistory } from "./activity";
import { given, rejects } from "./checks";
import type { Deposit } from "./deposit";
import type { World } from "./setup";

export async function verifyTakingBack(
  world: World,
  ctx: Accounts & Deposit & ActivityHistory,
): Promise<void> {
  const { history, ownSecrets, E, A, X } = world;
  const { eEngine, EC, eSecrets, eActor, eLog } = ctx;

  console.log("\ntaking back:");
  const paidOut = await syncActivity(history, eEngine, EC, E, ownSecrets(eSecrets, 2), eLog);
  const salaryTo = (who: string) =>
    given(
      paidOut.entries
        .filter(({ kind, counterparty }) => kind === "payroll" && counterparty === who)
        .at(-1),
      "a paid salary",
    );
  await rejects("a salary of someone who joined stays theirs (5)", 5, () =>
    takeBackSalary(history, eActor, eSecrets, salaryTo(A)),
  );
  await rejects("one of someone who never joined has to wait for a year (9)", 9, () =>
    takeBackSalary(history, eActor, eSecrets, salaryTo(X)),
  );
}
