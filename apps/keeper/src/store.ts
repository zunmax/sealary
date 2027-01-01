import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { PreparedPayment, Transfer } from "@sealary/sdk";

type RunId = { payroll: string; runId: number };

/** A run to pay at `dueAt` (Unix seconds). `escrow` is the commitment to the money that was set aside for it. */
export type ScheduledRun = RunId & { dueAt: number; escrow: string; payments: PreparedPayment[] };

/** A scheduled run whose time has come; `attempts` counts the tries that failed. */
export type DueRun = RunId & { escrow: string; attempts: number };

/** A transfer from another chain waiting to be delivered, and when it was handed in (Unix seconds). `failures` counts the
turns in which a delivery failed. */
export type WaitingTransfer = Transfer & { addedAt: number; failures: number };

/** More than honest use needs, and few enough to check them all within a minute or so. */
const MAX_WAITING_TRANSFERS = 1_000;

const DAY_SECONDS = 86_400;

/** Selects the runs that the keeper has not tried to pay. Its parameter is the time. */
const NOT_DUE_YET = "due_at > ? and attempts = 0";

/** Prepared payments of scheduled runs, kept until the run is paid, and transfers from other chains until they are
delivered. The payments hold proofs, not keys or readable amounts. */
export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      pragma secure_delete = on;
      create table if not exists runs (
        payroll text not null,
        run_id integer not null,
        due_at integer not null,
        escrow text not null,
        is_funded integer not null default 1,
        attempts integer not null default 0,
        primary key (payroll, run_id)
      );
      create index if not exists runs_by_due on runs (due_at);
      create table if not exists payments (
        payroll text not null,
        run_id integer not null,
        position integer not null,
        locks text not null,
        salaries integer not null,
        data blob not null,
        primary key (payroll, run_id, position)
      );
      create table if not exists transfers (
        domain integer not null,
        hash text not null,
        added_at integer not null,
        due_at integer not null,
        failures integer not null default 0,
        primary key (domain, hash)
      );
      create index if not exists transfers_by_due on transfers (due_at);
      create table if not exists accepted (
        payroll text not null,
        run_id integer not null,
        salaries integer not null,
        at integer not null,
        primary key (payroll, run_id)
      );
    `);
  }

  private inTransaction(change: () => void): void {
    this.db.exec("begin");
    try {
      change();
      this.db.exec("commit");
    } catch (e) {
      this.db.exec("rollback");
      throw e;
    }
  }

  /** Whether this very run is stored already, with the same money behind it. The contract keeps a run's payments as they are. */
  isWaiting({ payroll, runId, escrow }: ScheduledRun): boolean {
    const waiting = this.db.prepare(
      "select 1 from runs where payroll = ? and run_id = ? and escrow = ?",
    );
    return waiting.get(payroll, runId, escrow) !== undefined;
  }

  /** Whether run `runId` of `payroll` is stored, which it is until it is paid or dropped. */
  holds(payroll: string, runId: number): boolean {
    const held = this.db.prepare("select 1 from runs where payroll = ? and run_id = ?");
    return held.get(payroll, runId) !== undefined;
  }

  /** Stores a run that is open. A payroll has one open run at a time, so whatever else of it still waits was cancelled and
  gives way. Once a run was due, the keeper may have paid a part of it, so it still counts. */
  save({ payroll, runId, dueAt, escrow, payments }: ScheduledRun, now: number): void {
    const insert = this.db.prepare(
      "insert into payments (payroll, run_id, position, locks, salaries, data) values (?, ?, ?, ?, ?, ?)",
    );
    const salaries = payments.reduce((sum, { locks }) => sum + locks.length, 0);
    const earlier = this.db
      .prepare(`select run_id, not (${NOT_DUE_YET}) as was_due from runs where payroll = ?`)
      .all(now, payroll);
    this.inTransaction(() => {
      for (const { run_id, was_due } of earlier)
        this.delete({ payroll, runId: Number(run_id) }, was_due === 1);
      this.db
        .prepare("insert into runs (payroll, run_id, due_at, escrow) values (?, ?, ?, ?)")
        .run(payroll, runId, dueAt, escrow);
      payments.forEach(({ locks, data }, position) =>
        insert.run(payroll, runId, position, locks.join(" "), locks.length, data),
      );
      this.db
        .prepare(
          "insert or replace into accepted (payroll, run_id, salaries, at) values (?, ?, ?, ?)",
        )
        .run(payroll, runId, salaries, now);
    });
  }

  /** How many salaries were taken in the last day, from `payroll` and from everyone, and how many wait to be sent. What
  waits for `payroll` until its payday is left out, since its next run replaces that. */
  load(payroll: string, now: number): { company: number; everyone: number; waiting: number } {
    const taken = this.db
      .prepare(
        `select coalesce(sum(salaries), 0) as everyone, coalesce(sum(salaries) filter (where payroll = ?), 0) as company from accepted where at > ? and not (payroll = ? and run_id in (select run_id from runs where payroll = ? and ${NOT_DUE_YET}))`,
      )
      .get(payroll, now - DAY_SECONDS, payroll, payroll, now) as {
      everyone: number;
      company: number;
    };
    const { waiting } = this.db
      .prepare("select coalesce(sum(salaries), 0) as waiting from payments where payroll <> ?")
      .get(payroll) as { waiting: number };
    return { ...taken, waiting };
  }

  /** The runs that were taken in the last day and still count, which a run that was cancelled before its payday does not. */
  accepted(now: number): RunId[] {
    const rows = this.db
      .prepare("select payroll, run_id from accepted where at > ?")
      .all(now - DAY_SECONDS);
    return rows.map((r) => ({ payroll: String(r.payroll), runId: Number(r.run_id) }));
  }

  /** Forgets what was taken more than a day ago, which no limit counts any longer. */
  forgetAccepted(now: number): void {
    this.db.prepare("delete from accepted where at <= ?").run(now - DAY_SECONDS);
  }

  /** The runs that are not due yet. */
  upcoming(now: number): (RunId & { escrow: string })[] {
    const rows = this.db
      .prepare(`select payroll, run_id, escrow from runs where ${NOT_DUE_YET}`)
      .all(now);
    return rows.map((r) => ({
      payroll: String(r.payroll),
      runId: Number(r.run_id),
      escrow: String(r.escrow),
    }));
  }

  /** Notes whether the money for a run that is not due yet was still there. A run that lacks it twice in a row is forgotten,
  because one read can come from a node that lags behind. */
  noteFunding(run: RunId, isFunded: boolean, now: number): void {
    const lacked = this.db
      .prepare(
        `select 1 from runs where payroll = ? and run_id = ? and is_funded = 0 and ${NOT_DUE_YET}`,
      )
      .get(run.payroll, run.runId, now);
    if (!isFunded && lacked) this.remove(run, false);
    else
      this.db
        .prepare("update runs set is_funded = ? where payroll = ? and run_id = ?")
        .run(isFunded ? 1 : 0, run.payroll, run.runId);
  }

  /** Runs whose time has come, the longest waiting first. */
  due(now: number): DueRun[] {
    const rows = this.db
      .prepare(
        "select payroll, run_id, escrow, attempts from runs where due_at <= ? order by due_at",
      )
      .all(now);
    return rows.map((r) => ({
      payroll: String(r.payroll),
      runId: Number(r.run_id),
      escrow: String(r.escrow),
      attempts: Number(r.attempts),
    }));
  }

  /** A run's payments in the order they must be submitted. */
  payments(payroll: string, runId: number): PreparedPayment[] {
    const rows = this.db
      .prepare(
        "select locks, data from payments where payroll = ? and run_id = ? order by position",
      )
      .all(payroll, runId);
    return rows.map((r) => ({
      locks: String(r.locks).split(" "),
      data: r.data as Uint8Array,
    }));
  }

  /** Records a failed try and when to try again. */
  postpone(payroll: string, runId: number, dueAt: number): void {
    this.db
      .prepare(
        "update runs set due_at = ?, attempts = attempts + 1 where payroll = ? and run_id = ?",
      )
      .run(dueAt, payroll, runId);
  }

  /** Forgets a run that takes no more payments. One that nobody was paid from no longer counts as taken either. */
  remove(run: RunId, wasPaid: boolean): void {
    this.inTransaction(() => this.delete(run, wasPaid));
  }

  /** Stores a transfer to deliver, unless it waits already; `false` when too many are waiting. */
  addTransfer({ domain, hash }: Transfer, now: number): boolean {
    const { changes } = this.db
      .prepare(
        "insert or ignore into transfers (domain, hash, added_at, due_at) select ?, ?, ?, ? where (select count(*) from transfers) < ?",
      )
      .run(domain, hash, now, now, MAX_WAITING_TRANSFERS);
    if (changes > 0) return true;
    const waiting = this.db.prepare("select 1 from transfers where domain = ? and hash = ?");
    return waiting.get(domain, hash) !== undefined;
  }

  /** Up to `limit` transfers whose next check has come, the longest waiting first. */
  dueTransfers(now: number, limit: number): WaitingTransfer[] {
    const rows = this.db
      .prepare(
        "select domain, hash, added_at, failures from transfers where due_at <= ? order by due_at limit ?",
      )
      .all(now, limit);
    return rows.map((r) => ({
      domain: Number(r.domain),
      hash: String(r.hash),
      addedAt: Number(r.added_at),
      failures: Number(r.failures),
    }));
  }

  postponeTransfer({ domain, hash, failures }: WaitingTransfer, dueAt: number): void {
    this.db
      .prepare("update transfers set due_at = ?, failures = ? where domain = ? and hash = ?")
      .run(dueAt, failures, domain, hash);
  }

  removeTransfer({ domain, hash }: Transfer): void {
    this.db.prepare("delete from transfers where domain = ? and hash = ?").run(domain, hash);
  }

  private delete({ payroll, runId }: RunId, isStillCounted: boolean): void {
    const tables = ["runs", "payments", ...(isStillCounted ? [] : ["accepted"])];
    for (const table of tables)
      this.db.prepare(`delete from ${table} where payroll = ? and run_id = ?`).run(payroll, runId);
  }
}
