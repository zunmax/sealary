import {
  auditTransferSenderChannel,
  type ConfidentialEvent,
  type StateEngine,
} from "stellar-confidential-token-sdk";

import { stampTimes, tokenEvents, type History } from "../stellar/events";
import { addSalaryFee, amountWithAnyKey, incomingKind, openPayment, spenderKinds } from "./books";

/** What an entry of the private account's history can be. */
export const ACTIVITY_KINDS = [
  /** Public USDC in and out of the private balance. */
  "deposit",
  "withdraw",
  /** Private transfers; `received` includes what an agent's budget paid. */
  "received",
  "sent",
  /** A salary that the owner got as an employee and added. Only their own list of salaries tells which one it was. */
  "salary",
  /** Incoming funds folded into the spendable balance. */
  "merge",
  /** A run's total set aside for a payroll contract, and what came back, if anything, when it closed. */
  "escrow",
  "returned",
  /** One salary paid out of this account's escrow, and Sealary's fee for all salaries of the same transaction. */
  "payroll",
  "payroll_fee",
  /** A salary that the company took back, because the person never signed in. */
  "salary_returned",
  /** The relayer's fee for a private transfer. */
  "relay_fee",
  /** What was set aside for an AI agent's budget, what came back from it, and one payment out of it. */
  "budget",
  "budget_returned",
  "agent_payment",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** One entry of the private account's history. */
export type Activity = {
  id: string;
  /** The token event it was read from, as the token's SDK refers to it. One event can give two entries. */
  event: string;
  kind: ActivityKind;
  ledger: number;
  txHash: string;
  /** Unix seconds the ledger closed; `null` until the indexer or the RPC tells it. */
  at: number | null;
  /** USDC stroops; private amounts are decrypted locally. */
  amount: bigint;
  /** The other address: sender, recipient, or payroll or budget contract. For a salary that was paid or taken back it is the
  employee's Stellar address. `null` for the account's own wallet, and for a salary that was added. */
  counterparty: string | null;
};

/** The account's activity plus the plaintext running balances needed to read the next events. */
export type ActivityLog = {
  cursor?: string;
  spendable: bigint;
  receiving: bigint;
  /** Oldest first. */
  entries: Activity[];
};

/** The log to start {@link syncActivity} with. */
export const emptyActivityLog = (): ActivityLog => ({ spendable: 0n, receiving: 0n, entries: [] });

/** A copy of `log` with the token events since its cursor that touch the account `me`, whose wallet is `wallet`.
`engine` opens private amounts with the account's keys, and `auditorSecrets`, one per epoch, the payments and salaries
it sent. */
export async function syncActivity(
  history: History,
  engine: StateEngine,
  me: string,
  wallet: string,
  auditorSecrets: bigint[],
  log: ActivityLog,
): Promise<ActivityLog> {
  const { events, cursor } = await tokenEvents(history, me, log.cursor);
  const kindsOf = await spenderKinds(history.client, me, events);
  const next: ActivityLog = {
    ...log,
    entries: log.entries.map((entry) => ({ ...entry })),
    cursor: cursor ?? log.cursor,
  };
  const salaryFee = BigInt(history.client.deployment.salaryFee);
  const other = (address: string) => (address === wallet || address === me ? null : address);
  const add = (
    ev: ConfidentialEvent,
    kind: ActivityKind,
    amount: bigint,
    counterparty: string | null,
  ) =>
    next.entries.push({
      id: `${ev.cursor}:${kind}`,
      event: ev.cursor,
      kind,
      ledger: ev.ledger,
      txHash: ev.txHash,
      at: null,
      amount,
      counterparty,
    });

  for (const ev of events) {
    switch (ev.type) {
      case "deposit":
        if (ev.to === me) {
          next.receiving += ev.amount;
          add(ev, "deposit", ev.amount, other(ev.from));
        }
        break;
      case "merge":
        if (ev.account === me) {
          add(ev, "merge", next.receiving, null);
          next.spendable += next.receiving;
          next.receiving = 0n;
        }
        break;
      case "withdraw":
        if (ev.from === me) {
          next.spendable = engine.openSpendable(ev.bTilde, ev.sigma).v;
          add(ev, "withdraw", ev.amount, other(ev.to));
        }
        break;
      case "transfer":
        if (ev.from === me) {
          const after = engine.openSpendable(ev.bTilde, ev.sigma).v;
          const amount = amountWithAnyKey(
            auditorSecrets,
            (k) => auditTransferSenderChannel(k, ev).amount,
          );
          const fee = next.spendable - after - amount;
          if (fee > 0n) add(ev, "relay_fee", fee, null);
          add(ev, "sent", amount, ev.to);
          next.spendable = after;
        }
        if (ev.to === me) {
          const amount = engine.decryptIncoming(ev.rE, ev.vTilde, ev.sigma).vTransfer;
          next.receiving += amount;
          add(ev, "received", amount, ev.from);
        }
        break;
      case "set_spender":
        if (ev.account === me) {
          const after = engine.openSpendable(ev.bTilde, ev.sigma).v;
          add(ev, kindsOf(ev.spender).aside, next.spendable - after, ev.spender);
          next.spendable = after;
        }
        break;
      case "spender_transfer":
        if (ev.from === me) {
          const { paid } = kindsOf(ev.spender);
          if (paid === "payroll") addSalaryFee(next.entries, ev, salaryFee);
          const { amount, payee } = openPayment(auditorSecrets, ev);
          add(ev, paid, amount, payee);
        }
        if (ev.to === me) {
          const amount = engine.decryptIncoming(ev.rE, ev.vTilde, ev.sigmaANew).vTransfer;
          next.receiving += amount;
          const { kind, counterparty } = incomingKind(ev);
          add(ev, kind, amount, counterparty);
        }
        break;
      case "revoke_spender":
        if (ev.account === me) {
          const amount = engine.openAllowance(ev.spender, ev.aTilde, ev.allowanceSalt).v;
          next.spendable += amount;
          if (amount > 0n) add(ev, kindsOf(ev.spender).returned, amount, ev.spender);
        }
        break;
    }
  }

  /** Earlier entries are included, since an earlier read may have found no date for them. */
  await stampTimes(
    history,
    next.entries.filter((entry) => entry.at === null),
  );
  return next;
}
