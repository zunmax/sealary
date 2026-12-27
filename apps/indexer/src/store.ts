import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { endOfLedger } from "./paging-token";

/** A page ends with the event that brings its topics and values to this length. Anyone can cause events of 11 KB. */
const MAX_PAGE_LENGTH = 512 * 1024;

/** One stored contract event. `rpcId` is the RPC's fixed-width paging token, so sorting by it gives chain order. */
export type EventRow = {
  rpcId: string;
  contract: string;
  ledger: number;
  closedAt: number;
  txHash: string;
  op: number;
  ev: number;
  topic: string;
  value: string;
};

export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      create table if not exists events (
        rpc_id text primary key,
        contract text not null,
        ledger integer not null,
        closed_at integer not null,
        tx_hash text not null,
        op integer not null,
        ev integer not null,
        topic text not null,
        value text not null
      );
      create index if not exists events_by_contract on events (contract, rpc_id);
      create index if not exists events_by_ledger on events (contract, ledger, closed_at);
      create table if not exists event_accounts (
        account text not null,
        rpc_id text not null,
        primary key (account, rpc_id)
      ) without rowid;
      create table if not exists meta (key text primary key, value text not null);
    `);
  }

  private meta(key: string): string | null {
    const row = this.db.prepare("select value from meta where key = ?").get(key) as
      { value: string } | undefined;
    return row?.value ?? null;
  }

  /** Where the next read continues, as an RPC cursor; `null` before the first page. */
  cursor(): string | null {
    return this.meta("cursor");
  }

  /** The last ledger whose events are all stored; 0 before the first page. */
  syncedLedger(): number {
    return Number(this.meta("synced_ledger") ?? 0);
  }

  /** Stores a page of events, the accounts each one names in its topics, and the cursor after it in one transaction, so
  a crash never skips events. */
  savePage(
    rows: { row: EventRow; accounts: string[] }[],
    cursor: string,
    syncedLedger: number,
  ): void {
    const insert = this.db.prepare(
      "insert or ignore into events (rpc_id, contract, ledger, closed_at, tx_hash, op, ev, topic, value) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const link = this.db.prepare(
      "insert or ignore into event_accounts (account, rpc_id) values (?, ?)",
    );
    const setMeta = this.db.prepare(
      "insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value",
    );
    this.db.exec("begin");
    try {
      for (const { row: r, accounts } of rows) {
        insert.run(
          r.rpcId,
          r.contract,
          r.ledger,
          r.closedAt,
          r.txHash,
          r.op,
          r.ev,
          r.topic,
          r.value,
        );
        for (const account of accounts) link.run(account, r.rpcId);
      }
      setMeta.run("cursor", cursor);
      setMeta.run("synced_ledger", String(syncedLedger));
      this.db.exec("commit");
    } catch (e) {
      this.db.exec("rollback");
      throw e;
    }
  }

  /** Up to `limit` events of `contract` in chain order; with `account`, only those naming it in a topic. `next` is where the
  following page continues, and `null` after the last one. */
  events(
    contract: string,
    startLedger: number,
    endLedger: number,
    cursor: string | null,
    limit: number,
    account: string | null,
  ): { rows: Omit<EventRow, "contract">[]; next: string | null } {
    const start = startLedger > 0 ? endOfLedger(startLedger - 1) : "";
    const after = cursor !== null && cursor > start ? cursor : start;
    const columns = "e.rpc_id, e.ledger, e.closed_at, e.tx_hash, e.op, e.ev, e.topic, e.value";
    /** The ledgers are given as ids, since an index then serves the range, the order and the limit together. */
    const found = (
      account
        ? this.db
            .prepare(
              `select ${columns} from event_accounts a join events e on e.rpc_id = a.rpc_id where a.account = ? and a.rpc_id > ? and a.rpc_id <= ? and e.contract = ? order by a.rpc_id limit ?`,
            )
            .iterate(account, after, endOfLedger(endLedger), contract, limit)
        : this.db
            .prepare(
              `select ${columns} from events e where e.contract = ? and e.rpc_id > ? and e.rpc_id <= ? order by e.rpc_id limit ?`,
            )
            .iterate(contract, after, endOfLedger(endLedger), limit)
    ) as Iterable<Record<string, string | number>>;
    const rows: Omit<EventRow, "contract">[] = [];
    let length = 0;
    for (const r of found) {
      const row = {
        rpcId: String(r.rpc_id),
        ledger: Number(r.ledger),
        closedAt: Number(r.closed_at),
        txHash: String(r.tx_hash),
        op: Number(r.op),
        ev: Number(r.ev),
        topic: String(r.topic),
        value: String(r.value),
      };
      rows.push(row);
      length += row.topic.length + row.value.length;
      if (rows.length === limit || length >= MAX_PAGE_LENGTH) return { rows, next: row.rpcId };
    }
    return { rows, next: null };
  }

  /** Close times of the first `limit` ledgers in `[start, end]` that hold events of `contract`, in ledger order. */
  closeTimes(
    contract: string,
    start: number,
    end: number,
    limit: number,
  ): { ledger: number; closedAt: number }[] {
    const rows = this.db
      .prepare(
        "select distinct ledger, closed_at from events where contract = ? and ledger >= ? and ledger <= ? order by ledger limit ?",
      )
      .all(contract, start, end, limit) as { ledger: number; closed_at: number }[];
    return rows.map((r) => ({ ledger: Number(r.ledger), closedAt: Number(r.closed_at) }));
  }
}
