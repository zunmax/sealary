/** Opening a payroll run, paying its first batch before anyone joins, and cancelling what is left. */
import { nativeToScVal, xdr } from "@stellar/stellar-sdk";
import {
  feeCredit,
  invokeAs,
  leaveWaitingKeys,
  readRunNote,
  waitingKeyFor,
  walletBalances,
  type RunPayment,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, given, rejects, step } from "./checks";
import type { Deposit } from "./deposit";
import type { DirectoryResult } from "./directory";
import type { PayrollSetup } from "./payroll";
import { SALARY_FEE, USDC, type World } from "./setup";

export type RunOpened = Awaited<ReturnType<typeof openRun>>;
export type PayBatch = Awaited<ReturnType<typeof payFirstBatch>>;

export async function openRun(
  world: World,
  ctx: Accounts & Deposit & DirectoryResult & PayrollSetup,
) {
  const { client, nowSeconds, runOf, locksVal, token, relayerUrl, A, B, C, X, runProvers } = world;
  const { eSecrets, EC, eActor, eClassic, eEngine, loaded, payroll, payrollId } = ctx;

  console.log("\nrun:");
  const now = nowSeconds();
  const u64 = (n: number) => nativeToScVal(BigInt(n), { type: "u64" });
  const [lock1, lock2] = ["01".repeat(32), "02".repeat(32)] as const;
  /** The contract checks the run before it reads the escrow data, so an empty one is enough to test those checks. */
  const none = xdr.ScVal.scvVec([]);
  const rawOpen = async (
    opensAt: number,
    closesAt: number,
    locks: string[],
    number?: number,
  ): Promise<void> => {
    const window = [u64(opensAt), u64(closesAt)];
    const next = xdr.ScVal.scvU32(number ?? (await payroll.runCount()));
    const args = [next, ...window, locksVal(locks), xdr.ScVal.scvBytes(Buffer.alloc(0)), none];
    await invokeAs(client, eActor, payrollId, "open_run", args, "open_run");
  };
  await rejects("a run with another number than the next rejected (14)", 14, () =>
    rawOpen(now - 600, now + 3600, [lock1], 1),
  );
  await rejects("a run with no payees rejected (9)", 9, () => rawOpen(now - 600, now + 3600, []));
  await rejects("a run with the same salary twice rejected (8)", 8, () =>
    rawOpen(now - 600, now + 3600, [lock1, lock2, lock1]),
  );
  await rejects("run that closes before it opens rejected (10)", 10, () =>
    rawOpen(now + 100, now, [lock1, lock2]),
  );
  /** Nobody has joined yet: the company knows nothing of these people but their normal addresses. */
  const duePayments: RunPayment[] = [
    { employee: A, amount: USDC(3), hasKey: false },
    { employee: B, amount: USDC(1.5), hasKey: false },
  ];
  /** Nothing is left for carol, so that her joining can be compared with bob's. */
  const leftKeys = await Promise.all(
    [A, B, X].map((who) => waitingKeyFor(token, eSecrets.root, EC, who)),
  );
  await step("the company left the keys of alice, bob and the outsider", () =>
    leaveWaitingKeys(relayerUrl, leftKeys),
  );
  await step("leaving them again changes nothing", () => leaveWaitingKeys(relayerUrl, leftKeys));
  /** Its window starts in two minutes, so it opens and its payments fail at first. Carol's part is never paid, and returns
  when the run is cancelled. */
  const run0 = runOf(nowSeconds() + 120, [
    ...duePayments,
    { employee: C, amount: USDC(0.5), hasKey: false },
  ]);
  await rejects("only the employer's account can open a run", /Error\(Auth/, () =>
    payroll.payNow(eClassic, eSecrets, eEngine, run0, runProvers),
  );
  await rejects("a run made from an older directory does not open", /another device/, () =>
    payroll.payNow(
      eActor,
      eSecrets,
      eEngine,
      { ...run0, directoryHash: new Uint8Array(32) },
      runProvers,
    ),
  );
  const directoryHash = given(loaded, "the directory").hash;
  await rejects("a run opens before its window and pays nobody yet (4)", 4, () =>
    payroll.payNow(eActor, eSecrets, eEngine, { ...run0, directoryHash }, runProvers),
  );
  const runId = 0;
  const locks = await payroll.salaryLocks(eSecrets, runId, run0.payments);
  const [aliceLock, bobLock, carolLock] = [A, B, C].map((employee) =>
    given(locks.get(employee), "the lock of a salary"),
  ) as [string, string, string];
  const listed = given(await payroll.payees(runId), "the payees of run 0").map((p) => p.lock);
  check(
    "run 0 stays open and lists three locks, which only the company can match to people",
    (await payroll.runCount()) === 1 &&
      (await payroll.run(runId)).payeeCount === 3 &&
      listed.length === 3 &&
      [aliceLock, bobLock, carolLock].every((lock) => listed.includes(lock)),
  );
  const note = await readRunNote(client, eSecrets);
  check(
    "the owner reads back whom each lock was made for, and how much they get",
    note?.runId === runId &&
      note.payments.length === 3 &&
      note.payments.every(
        (paid, i) =>
          locks.get(paid.employee) === listed[i] &&
          run0.payments.some(
            ({ employee, amount }) => employee === paid.employee && amount === paid.amount,
          ),
      ),
  );
  check(
    "the payroll's keys read 5.6 USDC in escrow: 5 of salaries and 0.2 for each",
    (await payroll.escrow(eSecrets)) === USDC(5.6),
  );
  check("employer private balance is 14.4 USDC", (await eEngine.sync()).spendable.v === USDC(14.4));
  await rejects("second open run rejected (7)", 7, () => rawOpen(now, now + 3600, [lock1]));

  return { runId, run0, duePayments, leftKeys, aliceLock, carolLock, lock1 };
}

export async function payFirstBatch(world: World, ctx: Accounts & PayrollSetup & RunOpened) {
  const { client, windowOf, asWallet, locksVal, outsider, provers } = world;
  const { fees, eActor, eSecrets, EC, payroll, payrollId } = ctx;
  const { run0, runId, duePayments, aliceLock, carolLock, lock1 } = ctx;

  console.log("\npay:");
  await windowOf(run0.opensAt);
  const feesBefore = (await walletBalances(client, fees.publicKey())).xlm;
  const batches: [number, number][] = [];
  await step("employer paid alice 3 and bob 1.5 USDC, before either joined", () =>
    payroll.pay(eActor, eSecrets, runId, duePayments, provers.salaries, ({ from, to }) =>
      batches.push([from, to]),
    ),
  );
  check("both payments went in one transaction", batches.join(" ") === "0,2 2,2");
  check(
    "the fee wallet paid the network fee",
    (await walletBalances(client, fees.publicKey())).xlm < feesBefore,
  );
  check(
    "only alice and bob are marked paid",
    given(await payroll.payees(runId), "the payees of run 0").every(
      (p) => p.isPaid === (p.lock !== carolLock),
    ),
  );
  check("run 0 counts two payments", (await payroll.run(runId)).paid === 2);
  check(
    "0.7 USDC left in escrow: carol's part and its fee",
    (await payroll.escrow(eSecrets)) === USDC(0.7),
  );
  check(
    "the two salary fees count towards the next deposit fees",
    (await feeCredit(client, EC)) === 2n * SALARY_FEE,
  );

  const rawPay = (lock: string) =>
    invokeAs(
      client,
      eActor,
      payrollId,
      "pay",
      [xdr.ScVal.scvU32(runId), locksVal([lock]), xdr.ScVal.scvBytes(Buffer.alloc(8))],
      "pay",
    );
  await rejects("paying alice twice rejected (2)", 2, () => rawPay(aliceLock));
  await rejects("paying a salary outside the run rejected (1)", 1, () => rawPay(lock1));
  await rejects("an outsider cannot cancel the run", /also needs a signature from/, () =>
    invokeAs(
      client,
      asWallet(outsider),
      payrollId,
      "close_run",
      [xdr.ScVal.scvU32(runId)],
      "close",
    ),
  );

  return { rawPay };
}

export async function cancelPayrollRun(
  world: World,
  ctx: Accounts & Deposit & PayrollSetup & RunOpened & PayBatch,
) {
  const { client } = world;
  const { eActor, eSecrets, EC, eEngine, payroll, payrollId, runId, carolLock, rawPay } = ctx;

  console.log("\ncancel:");
  await step("employer cancelled what run 0 had not paid", () =>
    payroll.cancelRun(eActor, eSecrets, runId),
  );
  check(
    "run 0 is closed and has no payee list left",
    (await payroll.run(runId)).isClosed && (await payroll.payees(runId)) === null,
  );
  check("escrow revoked", !(await client.isSpender(EC, payrollId)));
  check(
    "the run's amounts are gone from the account",
    (await readRunNote(client, eSecrets)) === null,
  );
  check(
    "leftover 0.7 USDC returned to the employer",
    (await eEngine.sync()).spendable.v === USDC(15.1),
  );
  await rejects("paying in a closed run rejected (3)", 3, () => rawPay(carolLock));
  await rejects("cancelling twice rejected (3)", 3, () =>
    payroll.cancelRun(eActor, eSecrets, runId),
  );
}
