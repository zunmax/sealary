/** Each account's own keys rebuild its history from the chain, with every movement, its amount and its ledger close time;
resuming from the cursor adds nothing twice. */
import { emptyActivityLog, syncActivity, type ActivityLog } from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check } from "./checks";
import type { Deposit } from "./deposit";
import type { PayrollSetup } from "./payroll";
import { SALARY_FEE, USDC, type World } from "./setup";

export type ActivityHistory = Awaited<ReturnType<typeof verifyActivity>>;

export async function verifyActivity(world: World, ctx: Accounts & Deposit & PayrollSetup) {
  const { history, ownSecrets, summary, E, A, B } = world;
  const { eSecrets, aSecrets, bSecrets, EC, AC, BC } = ctx;
  const { eEngine, aEngine, bEngine, payrollId } = ctx;

  console.log("\nactivity:");
  const eLog = await syncActivity(
    history,
    eEngine,
    EC,
    E,
    ownSecrets(eSecrets, 2),
    emptyActivityLog(),
  );
  const eWant = [
    `deposit:${USDC(20)}:-`,
    `merge:${USDC(20)}:-`,
    `escrow:${USDC(5.6)}:${payrollId}`,
    `payroll_fee:${2n * SALARY_FEE}:-`,
    `payroll:${USDC(3)}:${A}`,
    `payroll:${USDC(1.5)}:${B}`,
    `returned:${USDC(0.7)}:${payrollId}`,
    `sent:${USDC(2)}:${BC}`,
  ].join(" ");
  check(
    "employer history lists every movement with its amount",
    summary(eLog.entries) === eWant,
    summary(eLog.entries),
  );
  check(
    "employer history ends at the on-chain balance",
    eLog.spendable === USDC(13.1) && eLog.receiving === 0n,
  );
  check(
    "every entry carries its ledger close time",
    eLog.entries.every((a) => a.at !== null && Math.abs(a.at - Date.now() / 1000) < 7200),
  );
  const aLog = await syncActivity(
    history,
    aEngine,
    AC,
    A,
    ownSecrets(aSecrets, 1),
    emptyActivityLog(),
  );
  check(
    "alice's history shows her salary, which names no company",
    summary(aLog.entries) ===
      [`salary:${USDC(3)}:-`, `merge:${USDC(3)}:-`, `withdraw:${USDC(1)}:-`].join(" "),
    summary(aLog.entries),
  );
  const aResumed: ActivityLog = await syncActivity(
    history,
    aEngine,
    AC,
    A,
    ownSecrets(aSecrets, 1),
    aLog,
  );
  check(
    "resuming from the cursor adds nothing twice",
    aResumed.entries.length === aLog.entries.length,
  );
  const bLog = await syncActivity(
    history,
    bEngine,
    BC,
    B,
    ownSecrets(bSecrets, 1),
    emptyActivityLog(),
  );
  check(
    "bob's history shows the salary and the private payment",
    summary(bLog.entries) ===
      [`salary:${USDC(1.5)}:-`, `merge:${USDC(1.5)}:-`, `received:${USDC(2)}:${EC}`].join(" "),
    summary(bLog.entries),
  );

  return { eLog, bLog };
}
