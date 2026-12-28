import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  FREE_PER_SALARY,
  LOG_START,
  type LogPosition,
  type SignedPaymentCode,
  type WaitingKey,
  type WaitingPlace,
} from "@sealary/sdk";
import { z } from "zod";

/** Someone who joined: their payment code, and where the keys for their address wait. */
export type JoinedPerson = Pick<SignedPaymentCode, "code"> & WaitingPlace;

/** What the token's log says since the last time: who joined, which numbers were spent to add salaries, and which sealed keys
went out, in base64. */
export type LogNews = {
  people: JoinedPerson[];
  claims: { spent: string; txHash: string }[];
  keys: string[];
};

const DAY_SECONDS = 86_400;

/** A key that nobody left again for this long is deleted. A company can take its salary back after a year. */
const KEEP_DAYS = 400;

/** After this long a transaction is in the token's log or can no longer get there. It is valid for 180 seconds. */
const SETTLED_SECONDS = 600;

const logPosition = z.object({
  cursor: z.string().optional(),
  seen: z.number(),
  digest: z.string(),
  missing: z.number(),
});

/** What each paid salary allows the relayer to do for free, the waiting keys of people who did not join yet, and the sealed
keys for the next rounds. A key names neither its person nor its company, and is deleted after it was passed on. */
export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      pragma secure_delete = on;
      create table if not exists new_accounts (
        spent text primary key,
        account text not null
      );
      create table if not exists free_transactions (
        account text primary key,
        remaining integer not null check (remaining > 0)
      );
      create table if not exists sent_claims (
        tx_hash text primary key,
        account text not null,
        sent_at integer not null
      );
      create table if not exists waiting_keys (
        slot text not null,
        sealed text not null,
        batch text,
        left_on integer not null,
        primary key (slot, sealed)
      );
      create index if not exists waiting_keys_by_age on waiting_keys (left_on);
      create table if not exists queued_keys (
        sealed text primary key,
        batch text not null,
        queued_at integer not null,
        published_at integer
      );
      create table if not exists sent_keys (
        sealed text primary key,
        sent_at integer not null
      );
      create table if not exists joined_people (
        slot text primary key,
        secret blob not null,
        code text not null
      );
      create table if not exists log_position (
        id integer primary key check (id = 1),
        position text not null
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

  /** Whether the claim that spends the number `spent` may open `account`. The first account it is used for keeps it, so a
  failed creation can be tried again, but no salary opens a second account. */
  useForAccount(spent: string, account: string): boolean {
    this.db
      .prepare(
        "insert into new_accounts (spent, account) values (?, ?) on conflict (spent) do nothing",
      )
      .run(spent, account);
    const kept = this.db.prepare("select 1 from new_accounts where spent = ? and account = ?");
    return kept.get(spent, account) !== undefined;
  }

  freeTransactions(account: string): number {
    const row = this.db
      .prepare("select remaining from free_transactions where account = ?")
      .get(account);
    return Number(row?.remaining ?? 0);
  }

  /** Notes that transaction `hash`, which adds a salary to `account`, is about to be sent. When its answer gets lost, the
  account still gets its free transactions once the token's log names the hash. */
  salarySent(hash: string, account: string, now: number): void {
    this.db
      .prepare("insert into sent_claims (tx_hash, account, sent_at) values (?, ?, ?)")
      .run(hash, account, now);
  }

  /** Notes that transaction `hash` added its salary, which brings the account free transactions. */
  salaryAdded(hash: string): void {
    this.inTransaction(() => this.creditSalary(hash));
  }

  /** Forgets transaction `hash`, which added no salary. */
  salaryFailed(hash: string): void {
    this.db.prepare("delete from sent_claims where tx_hash = ?").run(hash);
  }

  /** Counts a salary once, although both the answer to its transaction and the token's log tell of it. Nobody needs to know
  any longer which claim opened the account, only that this claim opens no other. */
  private creditSalary(hash: string): void {
    const sent = this.db
      .prepare("delete from sent_claims where tx_hash = ? returning account")
      .get(hash);
    if (!sent) return;
    const account = String(sent.account);
    this.db.prepare("update new_accounts set account = '' where account = ?").run(account);
    this.addFree(account, FREE_PER_SALARY);
  }

  private addFree(account: string, count: number): void {
    this.db
      .prepare(
        "insert into free_transactions (account, remaining) values (?, ?) on conflict (account) do update set remaining = remaining + excluded.remaining",
      )
      .run(account, count);
  }

  /** Uses up one free transaction of `account`; `false` when none is left. */
  takeFreeTransaction(account: string): boolean {
    const last = this.db
      .prepare("delete from free_transactions where account = ? and remaining = 1")
      .run(account);
    if (last.changes > 0) return true;
    const { changes } = this.db
      .prepare("update free_transactions set remaining = remaining - 1 where account = ?")
      .run(account);
    return changes > 0;
  }

  /** Returns the free transaction of `account` that was taken for something the network refused. */
  giveBackFreeTransaction(account: string): void {
    this.addFree(account, 1);
  }

  /** Keeps `keys`, left at `now` in Unix seconds. The slots of one company must not show that they belong together, so only
  the day is stored, and a batch only for people who joined already. */
  leaveKeys(keys: WaitingKey[], now: number): void {
    const leave = this.db.prepare(`
      insert into waiting_keys (slot, sealed, batch, left_on)
      values (:slot, :sealed, (select :batch from joined_people where slot = :slot), :today)
      on conflict (slot, sealed) do update set left_on = excluded.left_on
    `);
    const batch = randomUUID();
    const today = Math.floor(now / DAY_SECONDS);
    this.inTransaction(() => {
      for (const { slot, sealed } of keys) leave.run({ slot, sealed, batch, today });
    });
  }

  /** Deletes waiting keys that are too old, and keys that went out more than a day ago. */
  deleteOld(now: number): void {
    this.inTransaction(() => {
      this.db
        .prepare("delete from waiting_keys where left_on < ?")
        .run(Math.floor(now / DAY_SECONDS) - KEEP_DAYS);
      this.db.prepare("delete from queued_keys where published_at < ?").run(now - DAY_SECONDS);
    });
  }

  /** How far the token's log was read. */
  position(): LogPosition {
    const row = this.db.prepare("select position from log_position where id = 1").get();
    return row ? logPosition.parse(JSON.parse(String(row.position))) : LOG_START;
  }

  /** Notes `news`, which is all that the token logged until `now` and until `position`. What was sent long before and is not in
  the log never arrived: its salaries are forgotten, and its keys go out again. */
  noteLog({ people, claims, keys }: LogNews, position: LogPosition, now: number): void {
    const join = this.db.prepare(
      "insert into joined_people (slot, secret, code) values (?, ?, ?) on conflict (slot) do nothing",
    );
    const forgetAccount = this.db.prepare("update new_accounts set account = '' where spent = ?");
    this.inTransaction(() => {
      for (const { slot, secret, code } of people) join.run(slot, secret, code);
      for (const { spent, txHash } of claims) {
        forgetAccount.run(spent);
        this.creditSalary(txHash);
      }
      this.markPublished(keys, now);
      for (const table of ["sent_claims", "sent_keys"])
        this.db.prepare(`delete from ${table} where sent_at < ?`).run(now - SETTLED_SECONDS);
      this.db
        .prepare(
          "insert into log_position (id, position) values (1, ?) on conflict (id) do update set position = excluded.position",
        )
        .run(JSON.stringify(position));
    });
  }

  /** Up to `limit` people who joined and have waiting keys, those who joined last first. */
  peopleWithKeys(limit: number): JoinedPerson[] {
    return this.db
      .prepare(
        "select slot, secret, code from joined_people where slot in (select slot from waiting_keys) order by rowid desc limit ?",
      )
      .all(limit)
      .map(({ slot, secret, code }) => ({
        slot: String(slot),
        secret: secret as Uint8Array,
        code: String(code),
      }));
  }

  /** The waiting keys in `slot`, each with the batch that it is queued in. The ones left last come first, and those of one day
  in a random order, since whoever left a key chose how its text begins. */
  waitingKeys(slot: string): { sealed: string; batch: string }[] {
    return this.db
      .prepare(
        "select sealed, coalesce(batch, slot) as batch from waiting_keys where slot = ? order by left_on desc, random()",
      )
      .all(slot)
      .map(({ sealed, batch }) => ({ sealed: String(sealed), batch: String(batch) }));
  }

  /** Replaces the waiting key `key` with `sealed`, the same key for its owner's payment code, in the queue. Without `sealed`,
  it only goes away. */
  queueWaiting(key: WaitingKey, sealed: string | null, batch: string, now: number): void {
    this.inTransaction(() => {
      this.db
        .prepare("delete from waiting_keys where slot = ? and sealed = ?")
        .run(key.slot, key.sealed);
      if (sealed) this.queue(sealed, batch, now);
    });
  }

  /** Queues `sealed` keys, in base64, that a company handed in at once. Those that wait or went out lately stay as they are. */
  queueKeys(sealed: string[], now: number): void {
    const batch = randomUUID();
    this.inTransaction(() => {
      for (const key of sealed) this.queue(key, batch, now);
    });
  }

  private queue(sealed: string, batch: string, now: number): void {
    this.db
      .prepare(
        "insert into queued_keys (sealed, batch, queued_at) values (?, ?, ?) on conflict (sealed) do nothing",
      )
      .run(sealed, batch, now);
  }

  /** The next `limit` queued keys. Those that waited for someone to join and those that companies handed in alternate. Within
  each kind, the batch that sent the fewest in the last day goes first, so that nobody fills the rounds. */
  nextKeys(limit: number): string[] {
    return this.db
      .prepare(
        `select sealed from (
          select sealed, queued_at,
            row_number() over (partition by has_waited order by turn, queued_at, id) as place
          from (
            select rowid as id, sealed, queued_at, published_at,
              batch in (select slot from joined_people) as has_waited,
              row_number() over (partition by batch order by rowid) as turn
            from queued_keys
          ) where published_at is null and sealed not in (select sealed from sent_keys)
        ) order by place, queued_at limit ?`,
      )
      .all(limit)
      .map(({ sealed }) => String(sealed));
  }

  /** Notes that a round with `sealed` is on its way. They go out again only once the token's log shows that it never
  arrived. */
  noteSent(sealed: string[], now: number): void {
    const note = this.db.prepare(
      "insert or replace into sent_keys (sealed, sent_at) values (?, ?)",
    );
    this.inTransaction(() => {
      for (const key of sealed) note.run(key, now);
    });
  }

  /** Notes that `sealed` went out at `now`. They stay for a day, so that a company which hands them in again changes
  nothing. */
  notePublished(sealed: string[], now: number): void {
    this.inTransaction(() => this.markPublished(sealed, now));
  }

  private markPublished(sealed: string[], now: number): void {
    const publish = this.db.prepare("update queued_keys set published_at = ? where sealed = ?");
    const arrive = this.db.prepare("delete from sent_keys where sealed = ?");
    for (const key of sealed) {
      publish.run(now, key);
      arrive.run(key);
    }
  }
}
