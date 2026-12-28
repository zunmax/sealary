import { Address, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  SpenderWallet,
  buildSetSpenderWitness,
  encodeSetSpenderData,
  fpAdd,
  pointToBytes,
  type CircuitProver,
  type Signer,
  type StateEngine,
} from "stellar-confidential-token-sdk";

import { registerData, spendableForProof } from "../account/account";
import { auditorIdOf, ownAuditor } from "../account/auditor";
import { AccountClient } from "../account/contract-account";
import { payrollKeys, salaryEphemeral, type AccountSecrets } from "../account/keys";
import { fromHex, toHex } from "../crypto/encryption";
import { shuffled } from "../crypto/shuffled";
import { readingKeyFor, waitingKeyOf } from "../salaries/reading-key";
import { salaryTarget } from "../salaries/salary-key";
import { contractAddress, deployContract, instanceValue, saltFor } from "../stellar/deploy";
import type { SealaryClient } from "../stellar/network";
import { invokeAs, type Actor } from "../stellar/tx";
import { areProven, preparedPayment, type PreparedPayment } from "./prepared-payment";
import { SALARIES_PER_TRANSACTION, type SalariesProver } from "./salaries-prover";
import {
  delegationKey,
  genuineAllowance,
  lockOf,
  proveSalaries,
  salaryFees,
  type Allowance,
  type DueSalary,
  type ProvenSalaries,
  type RunPayment,
} from "./spender";
import { noRunNote, runNoteChange, sameDirectory } from "./vault";

/** Each employer deploys one payroll per token; a payroll is bound to the token it was created with. */
const payrollSalt = (token: string): Uint8Array => saltFor(`sealary/payroll/v1/${token}`);

/** The most people in one run; must equal `MAX_PAYEES` in `contracts/payroll`. */
export const MAX_PAYEES = 200;

/** `PayrollError` codes of `contracts/payroll`. */
export const PAYROLL_ERRORS: Record<number, string> = {
  1: "This salary is not part of the run.",
  2: "This person was already paid in this run.",
  3: "This run is closed.",
  4: "The run's payment window is not open.",
  5: "There is no run with this number.",
  6: "This is not a payment the employer scheduled.",
  7: "Pay or cancel the current run before starting a new one.",
  8: "The same person appears twice in the run.",
  9: "Add at least one person before starting a run.",
  10: "The run must close in the future, after it opens, and within 170 days.",
  11: `A run can pay at most ${MAX_PAYEES} people.`,
  12: "Choose at least one person to pay.",
  13: "A schedule cannot have more payments than the run has people.",
  14: "Another run was opened in the meantime, so this one paid nobody. Check who is paid before you try again.",
};

/** The most runs the contract returns in one read; must equal `MAX_RUNS_PAGE` in `contracts/payroll`. */
const RUNS_PAGE = 100;

/** A run to open; times are Unix seconds. */
export type NewRun = {
  opensAt: number;
  closesAt: number;
  payments: RunPayment[];
  /** The hash of the directory that `payments` were taken from. The run does not open once the directory has changed. */
  directoryHash?: Uint8Array;
  /** The number the run has to get, which is `runCount()` at the time its payments were chosen. The run does not open when
  another one was opened since, which may have paid the same people. */
  runId?: number;
};

/** The provers of a run: `setSpender` proves the money that is set aside for it, and `salaries` the payments out of that. */
export type RunProvers = { setSpender: CircuitProver; salaries: SalariesProver };

/** How far a run is: those of `payments` before `from` are paid, and the next transaction pays those up to `to`. Both are
the number of payments once everyone is paid. */
export type PayProgress = { runId: number; payments: RunPayment[]; from: number; to: number };

type OnPaid = (progress: PayProgress) => void;

/** A run that is proven and not open yet: its `salaries`, in the order of its payee list, and what it sets aside. */
type ProvenRun = {
  runId: number;
  salaries: DueSalary[];
  escrow: Allowance;
  escrowData: xdr.ScVal;
};

/** A run's summary; the payee list itself is readable only while the run is open (see {@link PayrollClient.payees}). */
export type Run = {
  id: number;
  opensAt: number;
  closesAt: number;
  payeeCount: number;
  paid: number;
  isScheduled: boolean;
  isClosed: boolean;
};

/** `lock` is what locks one salary to its person, in hex. Only the company can tell whose it is ({@link readRunNote}). */
export type Payee = { lock: string; isPaid: boolean };

/** The list can be longer by the time the salaries reach it, and adding them then takes up to 24 hashes more or fewer, of a
million instructions each. The chance of more than 12 extra is below 1%. */
const PAYING = { spareInstructions: 12_000_000 };

/** Making the lock of a salary takes milliseconds, so the page gets a turn after this many. */
const LOCKS_PER_TURN = 10;

type RawRun = {
  opens_at: bigint;
  closes_at: bigint;
  payees: number;
  paid: number;
  scheduled: boolean;
  closed: boolean;
};

const addr = (a: string): xdr.ScVal => new Address(a).toScVal();
const u32 = (n: number): xdr.ScVal => xdr.ScVal.scvU32(n);
const u64 = (n: number): xdr.ScVal => nativeToScVal(BigInt(n), { type: "u64" });
const bytes = (b: Uint8Array): xdr.ScVal => xdr.ScVal.scvBytes(b);
const vec = (items: xdr.ScVal[]): xdr.ScVal => xdr.ScVal.scvVec(items);

const toRun = (r: RawRun, id: number): Run => ({
  id,
  opensAt: Number(r.opens_at),
  closesAt: Number(r.closes_at),
  payeeCount: r.payees,
  paid: r.paid,
  isScheduled: r.scheduled,
  isClosed: r.closed,
});

/** The address of the payroll on `token` that `deployer` creates, deployed or not. */
export const payrollAddress = (
  deployer: string,
  token: string,
  networkPassphrase: string,
): string => contractAddress(deployer, payrollSalt(token), networkPassphrase);

/** Deploys the payroll of the company whose Sealary account `secrets` belong to; `signer` signs and pays, and the
payroll's address derives from it. The payroll registers on the token in the same transaction. */
export async function deployPayroll(
  client: SealaryClient,
  signer: Signer,
  secrets: AccountSecrets,
  registerProver: CircuitProver,
): Promise<string> {
  const { token, auditorRegistry } = client.deployment;
  const id = payrollAddress(signer.publicKey, token, client.cfg.networkPassphrase);
  const proof = await registerData(payrollKeys(secrets.root, token, id), id, registerProver);
  const args = [
    addr(secrets.address),
    addr(token),
    addr(auditorRegistry),
    u32(await auditorIdOf(client, secrets.address)),
    proof,
  ];
  return deployContract(
    client,
    signer,
    client.deployment.payrollWasmHash,
    payrollSalt(token),
    args,
    "Deploying the payroll",
  );
}

/** Reads one payroll contract and runs it for its employer. */
export class PayrollClient {
  /** Closed runs read so far, from the first one on; they never change. */
  private closed: Run[] = [];
  /** The locks of the run they were last asked for, which never change. */
  private made: { runId: number; locks: Map<string, string> } | null = null;

  constructor(
    readonly client: SealaryClient,
    readonly id: string,
  ) {}

  private async read(method: string, args: xdr.ScVal[] = []): Promise<unknown> {
    return scValToNative(await this.client.simulate(this.id, method, args));
  }

  /** The confidential token this payroll pays in. */
  async token(): Promise<string> {
    return String(await this.read("token"));
  }

  /** The auditor registry this payroll sends scheduled payments with. Read from storage, as no function returns it. */
  async auditorRegistry(): Promise<string | null> {
    const registry = await instanceValue(this.client, this.id, "Registry");
    return registry && String(scValToNative(registry));
  }

  /** How many runs were ever opened, which is also the number that the next one gets. */
  async runCount(): Promise<number> {
    return Number(await this.read("run_count"));
  }

  /** One run by its number. The first run has the number 0. */
  async run(id: number): Promise<Run> {
    return toRun((await this.read("run", [u32(id)])) as RawRun, id);
  }

  /** Every run, oldest first. Runs already seen closed are not read again. */
  async runs(): Promise<Run[]> {
    const all = [...this.closed];
    for (;;) {
      const start = all.length;
      const page = (await this.read("runs", [u32(start), u32(RUNS_PAGE)])) as RawRun[];
      all.push(...page.map((run, i) => toRun(run, start + i)));
      if (page.length < RUNS_PAGE) break;
    }
    /** Only the newest run can be open, so the closed ones are always the first ones. */
    this.closed = all.filter((run) => run.isClosed);
    return all;
  }

  /** The payees of run `runId`, in the shuffled order it was opened with; `null` once it is closed, which its last payment
  can do between two reads. */
  async payees(runId: number): Promise<Payee[] | null> {
    let list: [Uint8Array, boolean][];
    try {
      list = (await this.read("payees", [u32(runId)])) as [Uint8Array, boolean][];
    } catch (e) {
      if ((await this.run(runId)).isClosed) return null;
      throw e;
    }
    return list.map(([lock, isPaid]) => ({ lock: toHex(lock), isPaid }));
  }

  /** The hex SHA-256 of each prepared payment of a scheduled run, in payee order; `null` when it has none. */
  async schedule(runId: number): Promise<string[] | null> {
    const key = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(this.id).toScAddress(),
        key: vec([xdr.ScVal.scvSymbol("Schedule"), u32(runId)]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    const [entry] = (await this.client.server.getLedgerEntries(key)).entries;
    if (!entry) return null;
    const { contractData } = xdr.expectUnionVariant(entry.val, "contractData");
    return (scValToNative(contractData.val) as Uint8Array[]).map(toHex);
  }

  private async delegation() {
    const company = String(await this.read("employer"));
    return { company, delegation: await this.client.spenderDelegation(company, this.id) };
  }

  /** The commitment to the employer's escrow, as hex; `null` when nothing is escrowed. Every payment changes it, and so does
  the employer who takes the money back. */
  async escrowCommitment(): Promise<string | null> {
    const { delegation } = await this.delegation();
    return delegation && toHex(pointToBytes(delegation.allowanceCommitment));
  }

  /** Whether the escrow covers `payments`, which nobody has sent yet, and their proofs hold in this order. */
  async canPay(payments: PreparedPayment[]): Promise<boolean> {
    const { company, delegation } = await this.delegation();
    if (!delegation) return false;
    return areProven(this.client, { company, payroll: this.id, delegation }, payments);
  }

  /** What is left of the employer's escrow, read with the payroll's keys; `null` when nothing is escrowed. */
  async escrow(secrets: AccountSecrets): Promise<bigint | null> {
    return (await this.wallet(secrets).allowance(secrets.address))?.v ?? null;
  }

  private keys(secrets: AccountSecrets) {
    return payrollKeys(secrets.root, this.client.deployment.token, this.id);
  }

  private wallet(secrets: AccountSecrets): SpenderWallet {
    return new SpenderWallet({ client: this.client, keys: this.keys(secrets), address: this.id });
  }

  private prove(
    secrets: AccountSecrets,
    escrow: Allowance,
    salaries: DueSalary[],
    prover: SalariesProver,
  ): AsyncGenerator<ProvenSalaries, void> {
    return proveSalaries(this.client, this.keys(secrets), secrets, escrow, salaries, prover);
  }

  /** The salaries that run `runId` pays for `payments`, in the same order. They need nothing but the address of each person,
  who may never have heard of Sealary, and come out the same every time. */
  private async salaries(
    { root }: AccountSecrets,
    runId: number,
    payments: RunPayment[],
  ): Promise<DueSalary[]> {
    const salaries: DueSalary[] = [];
    for (const payment of payments) {
      const { employee, hasKey } = payment;
      const ephemeral = salaryEphemeral(root, this.id, runId, employee);
      const readingKey = readingKeyFor(root, employee);
      const openedBy = hasKey ? readingKey : waitingKeyOf(readingKey);
      salaries.push({ ...payment, ephemeral, target: salaryTarget(employee, openedBy, ephemeral) });
      if (salaries.length % LOCKS_PER_TURN === 0) await new Promise((next) => setTimeout(next));
    }
    return salaries;
  }

  /** What locks the salary of each employee of `payments` in run `runId`, in hex, by employee. */
  async salaryLocks(
    secrets: AccountSecrets,
    runId: number,
    payments: RunPayment[],
  ): Promise<ReadonlyMap<string, string>> {
    if (this.made?.runId !== runId) this.made = { runId, locks: new Map() };
    const { locks } = this.made;
    const missing = payments.filter(({ employee }) => !locks.has(employee));
    for (const salary of await this.salaries(secrets, runId, missing))
      locks.set(salary.employee, lockOf(salary));
    return locks;
  }

  /** Proves what `run` sets aside: its salaries and Sealary's fee for each. The payees are shuffled, so their order says
  nothing about who is who. */
  private async proveRun(
    secrets: AccountSecrets,
    engine: StateEngine,
    run: NewRun,
    prover: CircuitProver,
  ): Promise<ProvenRun> {
    const payments = shuffled(run.payments);
    const total =
      payments.reduce((sum, p) => sum + p.amount, 0n) +
      salaryFees(this.client.deployment, payments.length);
    const [balance, left, { key: kAudS }, runId] = await Promise.all([
      spendableForProof(engine),
      this.wallet(secrets).allowance(secrets.address),
      ownAuditor(this.client, secrets),
      this.runCount(),
    ]);
    if (run.runId !== undefined && run.runId !== runId) throw new Error(PAYROLL_ERRORS[14]);
    /** The contract first returns what the last run left in escrow, so the proof starts from the two together. */
    const { v, r } = left
      ? { v: balance.v + left.v, r: fpAdd(balance.r, left.r) }
      : { v: balance.v, r: balance.r };
    if (v < total) throw new Error("Your private balance is lower than this run's total.");
    const salaries = await this.salaries(secrets, runId, payments);
    const w = buildSetSpenderWitness({
      keys: secrets.keys,
      v,
      r,
      amount: total,
      spender: this.id,
      yOp: this.keys(secrets).Y,
      kAudS,
    });
    const { proof } = await prover.prove(w.inputs);
    const escrowData = encodeSetSpenderData(w, proof);
    return { runId, salaries, escrow: w.allowance, escrowData };
  }

  /** Opens a proven run and stores encrypted whom it pays, in one transaction. Without `prepared` payments, the employer
  pays the run. */
  private async open(
    actor: Actor,
    secrets: AccountSecrets,
    { opensAt, closesAt, directoryHash }: NewRun,
    { runId, salaries, escrowData }: ProvenRun,
    prepared: PreparedPayment[],
  ): Promise<void> {
    const args = [
      u32(runId),
      u64(opensAt),
      u64(closesAt),
      vec(salaries.map((salary) => bytes(fromHex(lockOf(salary))))),
      escrowData,
      vec(prepared.map((p) => bytes(sha256(p.data)))),
    ];
    const changes = [await runNoteChange(this.client, secrets, runId, salaries)];
    if (directoryHash) changes.push(sameDirectory(this.client, directoryHash));
    const open = { contract: this.id, method: "open_run", args };
    const account = new AccountClient(this.client, secrets.address);
    await account.apply(actor, [open], changes, "Opening the run");
  }

  /** Sends `salaries` out of `escrow`, {@link SALARIES_PER_TRANSACTION} per transaction, once `opened` is done. The next
  transaction is proven while the one before it confirms. */
  private async sendSalaries(
    actor: Actor,
    secrets: AccountSecrets,
    { runId, salaries, escrow }: Pick<ProvenRun, "runId" | "salaries" | "escrow">,
    prover: SalariesProver,
    opened: Promise<void>,
    onPaid?: OnPaid,
  ): Promise<void> {
    const announce = (from: number) => {
      const to = Math.min(from + SALARIES_PER_TRANSACTION, salaries.length);
      onPaid?.({ runId, payments: salaries, from, to });
    };
    let next = 0;
    let sent = opened.then(() => announce(0));
    /** Awaited later, after the next proofs; until then a failure must not count as unhandled. */
    sent.catch(() => undefined);
    try {
      for await (const group of this.prove(secrets, escrow, salaries, prover)) {
        await sent;
        next += group.locks.length;
        const after = next;
        const locks = group.locks.map((lock) => bytes(fromHex(lock)));
        const args = [u32(runId), vec(locks), bytes(group.data)];
        sent = invokeAs(this.client, actor, this.id, "pay", args, "Paying", PAYING).then(() =>
          announce(after),
        );
        sent.catch(() => undefined);
      }
    } finally {
      await sent;
    }
  }

  /** Opens `run` and pays everyone in it, which also closes it; returns its number. Each transaction applies as a whole or
  not at all. When one fails, the run stays open: {@link pay} sends the rest, and {@link cancelRun} cancels it. */
  async payNow(
    actor: Actor,
    secrets: AccountSecrets,
    engine: StateEngine,
    run: NewRun,
    provers: RunProvers,
    onPaid?: OnPaid,
  ): Promise<number> {
    const proven = await this.proveRun(secrets, engine, run, provers.setSpender);
    const opened = this.open(actor, secrets, run, proven, []);
    await this.sendSalaries(actor, secrets, proven, provers.salaries, opened, onPaid);
    return proven.runId;
  }

  /** Opens `run` with every payment proven in advance, so anyone can submit them once its window starts. They come back in
  the order they must be submitted; `onProof` hears how many salaries are proven. */
  async scheduleRun(
    actor: Actor,
    secrets: AccountSecrets,
    engine: StateEngine,
    run: NewRun,
    provers: RunProvers,
    onProof?: (done: number) => void,
  ): Promise<{ runId: number; prepared: PreparedPayment[] }> {
    const proven = await this.proveRun(secrets, engine, run, provers.setSpender);
    const { runId, escrow, salaries } = proven;
    const prepared: PreparedPayment[] = [];
    let done = 0;
    onProof?.(done);
    for await (const group of this.prove(secrets, escrow, salaries, provers.salaries)) {
      prepared.push(preparedPayment(group));
      done += group.locks.length;
      onProof?.(done);
    }
    await this.open(actor, secrets, run, proven, prepared);
    return { runId, prepared };
  }

  /** Pays `payments` of the open run `runId`, such as those that are left after a transaction failed. */
  async pay(
    actor: Actor,
    secrets: AccountSecrets,
    runId: number,
    payments: RunPayment[],
    prover: SalariesProver,
    onPaid?: OnPaid,
  ): Promise<void> {
    const [allowance, salaries] = await Promise.all([
      this.wallet(secrets).allowanceForProof(secrets.address),
      this.salaries(secrets, runId, payments),
    ]);
    const escrow = genuineAllowance(allowance, delegationKey(secrets.keys, this.id));
    const due = { runId, salaries, escrow };
    await this.sendSalaries(actor, secrets, due, prover, Promise.resolve(), onPaid);
  }

  /** Submits a payment the employer prepared for the scheduled run `runId`; `actor` only pays the fee. */
  async payScheduled(actor: Actor, runId: number, { data }: PreparedPayment): Promise<void> {
    const args = [u32(runId), xdr.ScVal.fromXdr(data)];
    await invokeAs(this.client, actor, this.id, "pay_scheduled", args, "Paying", PAYING);
  }

  /** Cancels what the open run `runId` has not paid yet and returns that money to the balance. */
  async cancelRun(actor: Actor, secrets: AccountSecrets, runId: number): Promise<void> {
    const close = { contract: this.id, method: "close_run", args: [u32(runId)] };
    await new AccountClient(this.client, secrets.address).apply(
      actor,
      [close],
      [await noRunNote(this.client, secrets)],
      "Cancelling the run",
    );
  }
}
