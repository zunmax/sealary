import {
  auditSetSpender,
  auditSpenderTransferOwnerChannel,
  auditSpenderTransferRecipientChannel,
  auditTransferRecipientChannel,
  auditTransferSenderChannel,
  type ChainClient,
  type ConfidentialEvent,
  type SpenderTransferEvent,
} from "stellar-confidential-token-sdk";

import { budgetsOf } from "../agents/budget-keys";
import { readDirectory, type Directory } from "../payroll/vault";
import { isAmount, openPayee, sealedAmount } from "../salaries/salary-key";
import { auditReceipt } from "../salaries/salary-receipt";
import { salaryNote } from "../salary-event";
import { stampTimes, tokenEvents, type History } from "../stellar/events";
import type { Activity, ActivityKind } from "./activity";
import { grantIsCurrent, receivedGrant, type AccessKeys, type Grant } from "./grants";

type OpenedAmount = { amount: bigint; secret: bigint };

/** Decrypts an auditor channel with whichever of `secrets` the sender used, and tells which one that was. */
function openWithAnyKey(secrets: bigint[], open: (k: bigint) => bigint): OpenedAmount {
  for (const secret of [...secrets].reverse()) {
    const amount = open(secret);
    if (isAmount(amount)) return { amount, secret };
  }
  throw new Error("An amount could not be read with the keys of this access.");
}

/** The amount that `open` decrypts with whichever of the auditor `secrets` fits, newest first. */
export const amountWithAnyKey = (secrets: bigint[], open: (k: bigint) => bigint): bigint =>
  openWithAnyKey(secrets, open).amount;

/** A payment out of the money that its owner set aside, read with the owner's auditor `secrets`. Nobody else can tell whom
a salary is for, so the address of the employee comes from its note. */
export function openPayment(
  secrets: bigint[],
  ev: SpenderTransferEvent,
): { amount: bigint; payee: string } {
  const { amount, secret } = openWithAnyKey(
    secrets,
    (k) => auditSpenderTransferOwnerChannel(k, ev).amount,
  );
  const salary = salaryNote(ev);
  return { amount, payee: salary ? openPayee(salary.note, secret, sealedAmount(ev)) : ev.to };
}

/** What a ledger calls the private money that `ev` brought into an account, and whom it names for it. */
export function incomingKind(ev: SpenderTransferEvent): Pick<Activity, "kind" | "counterparty"> {
  switch (salaryNote(ev)?.kind) {
    case "claim":
      return { kind: "salary", counterparty: null };
    case "return":
      return { kind: "salary_returned", counterparty: ev.from };
    default:
      return { kind: "received", counterparty: ev.spender };
  }
}

/** What a ledger calls the money set aside for a contract, each payment out of it, and what came back. */
type SpenderKinds = Record<"aside" | "paid" | "returned", ActivityKind>;
const PAYROLL_KINDS: SpenderKinds = { aside: "escrow", paid: "payroll", returned: "returned" };
const BUDGET_KINDS: SpenderKinds = {
  aside: "budget",
  paid: "agent_payment",
  returned: "budget_returned",
};

/** Tells the agent budgets among the contracts that `account` let spend in `events` from its payroll. */
export async function spenderKinds(
  client: ChainClient,
  account: string,
  events: ConfidentialEvent[],
): Promise<(spender: string) => SpenderKinds> {
  const hasSpender = events.some(
    (ev) =>
      (ev.type === "set_spender" || ev.type === "revoke_spender"
        ? ev.account
        : ev.type === "spender_transfer" && ev.from) === account,
  );
  const budgets = hasSpender ? await budgetsOf(client, account) : new Set<string>();
  return (spender) => (budgets.has(spender) ? BUDGET_KINDS : PAYROLL_KINDS);
}

/** Adds the `fee` that the token took for one salary to `entries`, in one entry for all salaries of a transaction. */
export function addSalaryFee(
  entries: Activity[],
  { cursor, ledger, txHash }: ConfidentialEvent,
  fee: bigint,
): void {
  const taken = entries.find((e) => e.kind === "payroll_fee" && e.txHash === txHash);
  if (taken) taken.amount += fee;
  else {
    entries.push({
      id: `${cursor}:payroll_fee`,
      event: cursor,
      kind: "payroll_fee",
      ledger,
      txHash,
      at: null,
      amount: fee,
      counterparty: null,
    });
  }
}

/** Every movement of `grant.owner`'s private balance since the deployment, oldest first, read through the auditor
channels. The token encrypts what a closed run or an ended budget returns for the owner only, so that amount is computed:
what was set aside less what was paid from it and Sealary's fees. A relayer's fee cannot be told from these channels. */
export async function readBooks(history: History, grant: Grant): Promise<Activity[]> {
  const { client } = history;
  const account = await client.confidentialBalance(grant.owner);
  if (!account || account.auditorId !== grant.auditorId)
    throw new Error("This access does not belong to a Sealary account.");
  if (!(await grantIsCurrent(client, grant)))
    throw new Error("This access was withdrawn. Ask the owner for access again.");
  const { owner, auditorSecrets: keys } = grant;
  const { events } = await tokenEvents(history, owner);
  const kindsOf = await spenderKinds(client, owner, events);
  const salaryFee = BigInt(client.deployment.salaryFee);
  const out: Activity[] = [];
  /** What is left of the money set aside for each contract. */
  const escrow = new Map<string, bigint>();
  for (const ev of events) {
    const add = (kind: Activity["kind"], amount: bigint, counterparty: string | null) =>
      out.push({
        id: `${ev.cursor}:${kind}`,
        event: ev.cursor,
        kind,
        ledger: ev.ledger,
        txHash: ev.txHash,
        at: null,
        amount,
        counterparty,
      });
    switch (ev.type) {
      case "deposit":
        if (ev.to === owner) add("deposit", ev.amount, ev.from);
        break;
      case "withdraw":
        if (ev.from === owner) add("withdraw", ev.amount, ev.to === owner ? null : ev.to);
        break;
      case "transfer":
        if (ev.from === owner)
          add(
            "sent",
            amountWithAnyKey(keys, (k) => auditTransferSenderChannel(k, ev).amount),
            ev.to,
          );
        if (ev.to === owner)
          add(
            "received",
            amountWithAnyKey(keys, (k) => auditTransferRecipientChannel(k, ev).amount),
            ev.from,
          );
        break;
      case "set_spender":
        if (ev.account === owner) {
          const amount = amountWithAnyKey(keys, (k) => auditSetSpender(k, ev).amount);
          escrow.set(ev.spender, amount);
          add(kindsOf(ev.spender).aside, amount, ev.spender);
        }
        break;
      case "spender_transfer":
        if (ev.from === owner) {
          const { amount, payee } = openPayment(keys, ev);
          const { paid } = kindsOf(ev.spender);
          const fee = paid === "payroll" ? salaryFee : 0n;
          if (fee > 0n) addSalaryFee(out, ev, fee);
          escrow.set(ev.spender, (escrow.get(ev.spender) ?? 0n) - amount - fee);
          add(paid, amount, payee);
        }
        if (ev.to === owner) {
          const receipt = salaryNote(ev);
          const open = (k: bigint) =>
            receipt
              ? auditReceipt(receipt.note, k, ev)
              : auditSpenderTransferRecipientChannel(k, ev).amount;
          const { kind, counterparty } = incomingKind(ev);
          add(kind, amountWithAnyKey(keys, open), counterparty);
        }
        break;
      case "revoke_spender":
        if (ev.account === owner) {
          const left = escrow.get(ev.spender) ?? 0n;
          if (left > 0n) add(kindsOf(ev.spender).returned, left, ev.spender);
        }
        break;
    }
  }
  await stampTimes(history, out);
  return out;
}

/** The books `owner` shared with the holder of `keys`, with the names from their directory; `null` when nothing is shared. */
export async function readSharedBooks(
  history: History,
  owner: string,
  keys: AccessKeys,
): Promise<{ rows: Activity[]; directory: Directory | null } | null> {
  const grant = await receivedGrant(history.client, owner, keys);
  if (!grant) return null;
  const [rows, directory] = await Promise.all([
    readBooks(history, grant),
    readDirectory(history.client, owner, (epoch) =>
      epoch === grant.epoch ? grant.notesKey : null,
    ),
  ]);
  return { rows, directory };
}
