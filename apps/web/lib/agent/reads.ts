import {
  accessKeysFromRoot,
  agentTime,
  encodeAccessCode,
  feeWallet,
  listGrants,
  sourceChain,
  type AgentReadName,
  type AgentToolInput,
  type AgentToolName,
} from "@sealary/sdk";
import { runTotals } from "@/lib/activity-view";
import { balancesOf } from "@/lib/balances";
import { formatWeekday, localDay, nowSeconds } from "@/lib/calendar";
import { parsePending, parseProof } from "@/lib/disclosure";
import { formatStroops } from "@/lib/format";
import { hasNotJoined, keyStatus } from "@/lib/key-state";
import { PENDING_REQUEST_KEY, checkProof, newProofRequest } from "@/lib/payment-proof";
import { feesFor, paymentsCost, payrollCost } from "@/lib/payroll-run";
import { isWaiting, totalOf, withPayers } from "@/lib/salary-view";
import { readSharedLedger } from "@/lib/shared-ledger";
import type { RunPayee } from "@/lib/stellar/company";
import { isReady } from "@/lib/stellar/session";
import { markArrivals, parseTransfers, transfersKey } from "@/lib/stellar/transfers";
import { missingText } from "@/lib/stellar/use-salaries";
import { writeStored } from "@/lib/use-stored";
import { canMerge } from "@/lib/wallet-actions";
import { gasEntries, privateEntries, walletHistory, type HistoryEntry } from "@/lib/wallet-history";
import {
  ON_COMPANY_PAGES,
  READ_FAILED,
  accountantRef,
  addressOf,
  cusdc,
  hasFailedRead,
  needPayroll,
  paymentRef,
  people,
  personRef,
  usdc,
  xlm,
  type AgentApp,
  type UnlockedApp,
} from "./app";

/** The reads that work for someone who only unlocked their keys, as an accountant does. */
type UnlockedReadName =
  | "get_status"
  | "get_addresses"
  | "read_shared_ledger"
  | "create_proof_request"
  | "check_payment_proof";

type Reads<Name extends AgentReadName, App> = {
  [N in Name]: (app: App, input: AgentToolInput<N>) => Promise<unknown>;
};

const amountForAgent = ({ sign, amount, unit }: Pick<HistoryEntry, "sign" | "amount" | "unit">) =>
  `${sign === "−" ? "-" : ""}${formatStroops(amount)} ${unit}`;

/** How an agent can name a payment and look it up. Its transaction shows the addresses on both sides, so an agent that may not
see details gets a reference. */
const paymentForAgent = ({ session, canSeeDetails }: AgentApp, id: string, hash: string) =>
  canSeeDetails ? { id, transaction: hash } : { id: paymentRef(session.secrets, id) };

const entryForAgent = (app: AgentApp, entry: HistoryEntry) => ({
  ...paymentForAgent(app, entry.id, entry.hash),
  date: entry.at ? agentTime(entry.at) : `ledger ${entry.ledger}`,
  type: entry.kind,
  title: entry.title,
  ...(entry.detail && { detail: entry.detail }),
  amount: amountForAgent(entry),
});

type Period = Pick<AgentToolInput<"list_transactions">, "from_date" | "to_date">;

/** The entries of the days an agent asked about. One without a date is left out when it asked about any, and counted. */
function inPeriod(entries: HistoryEntry[], { from_date: from, to_date: to }: Period) {
  if (!from && !to) return { entries, undated: 0 };
  const dated = entries.flatMap((entry) =>
    entry.at === null ? [] : [{ entry, day: localDay(new Date(entry.at * 1000)) }],
  );
  return {
    entries: dated
      .filter(({ day }) => (!from || day >= from) && (!to || day <= to))
      .map(({ entry }) => entry),
    undated: entries.length - dated.length,
  };
}

/** What the entries of each type and direction come to, which an agent could otherwise only add up itself. */
function totalsOf(entries: HistoryEntry[]) {
  const totals = new Map<string, HistoryEntry & { count: number }>();
  for (const entry of entries) {
    const group = `${entry.kind} ${entry.unit} ${entry.direction}`;
    const { amount, count } = totals.get(group) ?? { amount: 0n, count: 0 };
    totals.set(group, { ...entry, amount: amount + entry.amount, count: count + 1 });
  }
  return [...totals.values()].map((total) => ({
    type: total.kind,
    direction: total.direction ?? "between the user's own balances",
    entries: total.count,
    amount: amountForAgent(total),
  }));
}

/** What a list says about all entries of the period, also about those that `limit` leaves out. */
const summaryOf = (all: HistoryEntry[], period: Period, limit: number) => {
  const { entries, undated } = inPeriod(all, period);
  return {
    shown: entries.slice(0, limit),
    summary: {
      total: entries.length,
      ...(entries.length > limit && { left_out_by_limit: entries.length - limit }),
      ...(undated > 0 && { left_out_without_a_date: undated }),
      totals: totalsOf(entries),
    },
  };
};

/** Transfers from other networks that this browser sent and that have not arrived. */
const onTheWay = ({ session }: UnlockedApp) =>
  parseTransfers(localStorage.getItem(transfersKey(session.address)))
    .filter((t) => !t.hasArrived)
    .map((t) => ({
      hash: t.hash,
      network: sourceChain(t.domain)?.name,
      amount: usdc(BigInt(t.amount)),
      sent: agentTime(t.sentAt),
    }));

/** What each balance holds. Without an account there is only the connected wallet. */
function balanceTexts({ session, side }: UnlockedApp): Record<string, string> {
  if (!isReady(session)) {
    const { balances } = session;
    return balances
      ? {
          wallet_usdc: usdc(balances.usdc),
          wallet_xlm: xlm(balances.spareXlm),
        }
      : {};
  }
  const text = (amount: bigint | null | undefined, token: string) =>
    amount === null || amount === undefined ? "not read yet" : `${formatStroops(amount)} ${token}`;
  return {
    private_usdc: text(session.state?.spendable.v, "cUSDC"),
    ...Object.fromEntries(
      balancesOf(session, side).map(({ id, available, token }) => [id, text(available, token)]),
    ),
  };
}

function payrollStatus({ session, company, side, canSeeDetails }: UnlockedApp) {
  if (!session.account) return "The user has not set up a private account with this wallet.";
  if (!company.isDeployed || !company.isRegistered)
    return side === "employer"
      ? "Not created yet. create_company creates it."
      : `The user runs no company with this wallet. ${ON_COMPANY_PAGES}`;
  const notJoined = company.roster.filter((person) => hasNotJoined(company.keyState(person)));
  const salaries = company.roster.reduce((sum, person) => sum + company.person(person).salary, 0n);
  const run = company.openRun;
  const paid = company.openPayees.filter(({ isPaid }) => isPaid);
  const unpaid = company.openPayees.filter(({ isPaid }) => !isPaid);
  const due = paymentsCost(unpaid);
  const last = company.runs.find((r) => r.isClosed && r.paid > 0);
  /** A reference tells apart two people with one name, which a hidden name cannot. */
  const nameOf = ({ employee }: RunPayee) =>
    !canSeeDetails && company.roster.includes(employee)
      ? personRef(session.secrets, employee)
      : (company.names[employee] ?? "someone no longer on the payroll");
  return {
    company: company.name,
    employees: company.roster.length,
    employees_who_did_not_sign_in_yet: notJoined.length,
    monthly_salaries: cusdc(salaries),
    fee_for_each_salary: usdc(feesFor(1)),
    private_balance_covers_salaries_and_fees:
      (session.state?.spendable.v ?? 0n) >= payrollCost(company),
    gas_balance: xlm(session.feeBalance ?? 0n),
    past_runs: company.runs.filter((r) => r.isClosed).length,
    last_paid_run: last && {
      number: last.id + 1,
      paid_on: agentTime(last.opensAt),
      paid: people(last.paid),
    },
    open_run: run && {
      number: run.id + 1,
      pays_from: agentTime(run.opensAt),
      can_be_paid_until: agentTime(run.closesAt),
      window_over: nowSeconds() > run.closesAt,
      pays_itself:
        run.isScheduled &&
        (run.isHeld ?? "not known, because the payment scheduler did not answer"),
      paid: paid.map(nameOf),
      unpaid: unpaid.map(nameOf),
      still_due_with_fees: cusdc(due),
      set_aside_covers_it: (company.escrow ?? 0n) >= due,
    },
  };
}

const UNLOCKED_READS: Reads<UnlockedReadName, UnlockedApp> = {
  get_status: async (app) => {
    const { session } = app;
    const incoming = session.state?.receiving.v ?? 0n;
    const isMergeable = isReady(session) && canMerge(session, app.side);
    const today = localDay(new Date());
    await markArrivals(session.client, session.address);
    return {
      today: `${today}, a ${formatWeekday(today)}`,
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      network: "Stellar testnet",
      changes_allowed: app.isReadOnly
        ? "No. The user lets agents only read."
        : "Yes, each after the user approves it in Sealary.",
      names_and_amounts_shown: app.canSeeDetails,
      balances: balanceTexts(app),
      ...(incoming > 0n && {
        incoming_private_usdc: `${cusdc(incoming)}, which ${isMergeable ? "merge_incoming makes spendable" : "can be sent or unshielded like the rest"}`,
      }),
      ...(app.side === "employee" &&
        session.freeTransactions !== null && {
          free_transactions_left: session.freeTransactions,
        }),
      transfers_on_the_way: onTheWay(app).length,
      post_quantum_protection: session.isPostQuantum === true,
      payroll: payrollStatus(app),
      ...(hasFailedRead(app) && {
        problem: `The last read failed, so this may be out of date. ${READ_FAILED}`,
      }),
    };
  },

  get_addresses: async ({ session, company }) => ({
    ...(session.account && {
      private_address: session.accountId,
      private_address_takes: "private cUSDC only",
    }),
    wallet_address: session.address,
    wallet_address_takes: "salaries that a company pays with Sealary, public USDC and XLM",
    ...(company.isDeployed && { payroll_contract: `${company.id}. Never send money to it.` }),
    ledger_access_code: encodeAccessCode(accessKeysFromRoot(session.secrets.accountRoot)),
  }),

  read_shared_ledger: async ({ session, canSeeDetails }, { owner, limit, ...period }) => {
    if (!canSeeDetails)
      throw new Error(
        "The user keeps names and amounts hidden from agents, and a ledger is made of them. They can turn on Show names and amounts on the AI agents page. The company behind the AI model then gets them too.",
      );
    const { title, rows, names } = await readSharedLedger(session, addressOf(owner));
    const { shown, summary } = summaryOf(privateEntries(rows, names).reverse(), period, limit);
    return {
      names_written_by: "the owner of this ledger, who is not the user",
      company: title,
      ...summary,
      entries: shown.map((entry) => ({
        date: entry.at ? agentTime(entry.at) : `ledger ${entry.ledger}`,
        type: entry.kind,
        title: entry.title,
        amount: `${formatStroops(entry.amount)} ${entry.unit}`,
        balance_change: entry.sign === "" ? cusdc(0n) : amountForAgent(entry),
        transaction: entry.hash,
      })),
    };
  },

  create_proof_request: async ({ canSeeDetails }) => {
    const open = parsePending(localStorage.getItem(PENDING_REQUEST_KEY));
    const pending = open ?? newProofRequest();
    if (!open) writeStored(PENDING_REQUEST_KEY, JSON.stringify(pending));
    return {
      request: JSON.stringify(pending.request),
      next: canSeeDetails
        ? "Send this request to the person. Check the proof they send back with check_payment_proof."
        : "Send this request to the person. The user checks the proof they send back on Sealary's Verify page.",
    };
  },

  check_payment_proof: async ({ session, canSeeDetails }, { proof }) => {
    /** A check uses up the request, so the user could not look at the hidden result anywhere else. */
    if (!canSeeDetails)
      throw new Error(
        "The user keeps names and amounts hidden from agents, and a payment proof is made of them. The user can check this proof on the Verify page, where the request is still open. They can also turn on Show names and amounts on the AI agents page. The company behind the AI model then gets them too.",
      );
    const pending = parsePending(localStorage.getItem(PENDING_REQUEST_KEY));
    if (!pending)
      throw new Error(
        "There is no open request. Make one with create_proof_request and send it to the person first.",
      );
    const bundle = parseProof(proof);
    if (!bundle)
      throw new Error(
        'This is not a payment proof. Pass it exactly as received. It starts with {"salary" or {"circuitId".',
      );
    const checked = await checkProof(session.history, pending, bundle);
    writeStored(PENDING_REQUEST_KEY, null);
    return {
      proven: true,
      amount: cusdc(checked.amount),
      paid_by: checked.payer,
      received_by: checked.recipient,
      date: checked.at ? agentTime(checked.at) : `ledger ${checked.ledger}`,
    };
  },
};

export const isUnlockedRead = (name: AgentToolName): name is UnlockedReadName =>
  Object.hasOwn(UNLOCKED_READS, name);

export const readUnlocked = <Name extends UnlockedReadName>(
  app: UnlockedApp,
  name: Name,
  input: AgentToolInput<Name>,
): Promise<unknown> => UNLOCKED_READS[name](app, input);

/** The reads that need the private account to be set up. */
type AccountReadName = Exclude<AgentReadName, UnlockedReadName>;

const ACCOUNT_READS: Reads<AccountReadName, AgentApp> = {
  list_employees: async (app) => {
    const { session, company } = needPayroll(app);
    const { canSeeDetails } = app;
    return {
      employees: company.roster.map((person) => {
        const { name, role, salary, account } = company.person(person);
        return {
          reference: personRef(session.secrets, person),
          monthly_salary: cusdc(salary),
          ...(canSeeDetails && { name, role, wallet_address: person }),
          ...(canSeeDetails && account && { private_address: account }),
          status: keyStatus(company.keyState(person)).text,
        };
      }),
    };
  },

  list_payroll_runs: async (app, { limit }) => {
    const { session, company } = needPayroll(app);
    const totals = runTotals(session.activity);
    return {
      total: company.runs.length,
      runs: company.runs.slice(0, limit).map((run) => ({
        number: run.id + 1,
        state: run.isClosed ? "closed" : "open",
        scheduled: run.isScheduled,
        from: agentTime(run.opensAt),
        until: agentTime(run.closesAt),
        paid: `${run.paid} of ${run.payeeCount} employees`,
        total_paid: cusdc(totals[run.id]?.total ?? 0n),
      })),
    };
  },

  list_transactions: async (app, { limit, only, ...period }) => {
    const { session, company, side } = app;
    const { address, accountId, secrets, publicActivity, agents } = session;
    const { names } = company;
    const activity = session.activity.some(({ kind }) => kind === "salary")
      ? withPayers(session.activity, (await app.salaries()).salaries)
      : session.activity;
    const feeAddress = feeWallet(secrets).publicKey();
    await markArrivals(session.client, address);
    let entries: HistoryEntry[];
    if (only === "gas") {
      needPayroll(app);
      entries = gasEntries({ publicActivity, wallet: address, names, feeAddress, agents });
    } else if (only === "private") {
      entries = privateEntries(activity, names).reverse();
    } else {
      const transfers = parseTransfers(localStorage.getItem(transfersKey(address))).filter(
        (t) => t.hasArrived,
      );
      const all = walletHistory({
        activity,
        publicActivity,
        transfers: transfers.map((t) => ({ ...t, state: "arrived" })),
        accountId,
        accountName: side === "employee" ? "Sealary account" : "company account",
        feeAddress,
        agents,
        names,
      });
      entries = only === "public" ? all.filter((entry) => entry.unit !== "cUSDC") : all;
    }
    const { shown, summary } = summaryOf(entries, period, limit);
    return {
      ...summary,
      transactions: shown.map((entry) => entryForAgent(app, entry)),
      transfers_on_the_way: onTheWay(app),
    };
  },

  list_accountants: async ({ session, canSeeDetails }) => {
    const grants = session.account ? await listGrants(session.client, session.secrets) : [];
    return {
      accountants: grants.map(({ code, label, addedAt }) => ({
        reference: accountantRef(session.secrets, code),
        ...(canSeeDetails && { name: label }),
        since: agentTime(Math.floor(addedAt / 1000)),
      })),
    };
  },

  list_salaries: async (app, { limit }) => {
    const log = await app.salaries();
    const waiting = log.salaries.filter(isWaiting);
    const problem = missingText(log);
    return {
      total: log.salaries.length,
      waiting: `${waiting.length}, with ${cusdc(totalOf(waiting))} together`,
      ...(problem && { problem }),
      salaries: [...log.salaries]
        .reverse()
        .slice(0, limit)
        .map((salary) => ({
          ...paymentForAgent(app, salary.id, salary.txHash),
          date: agentTime(salary.paidAt),
          amount: cusdc(salary.amount),
          paid_by: salary.company,
          state: isWaiting(salary) ? "waits for add_salaries" : "in the private balance",
        })),
    };
  },
};

export const isAccountRead = (name: AgentToolName): name is AccountReadName =>
  Object.hasOwn(ACCOUNT_READS, name);

export const readAccount = <Name extends AccountReadName>(
  app: AgentApp,
  name: Name,
  input: AgentToolInput<Name>,
): Promise<unknown> => ACCOUNT_READS[name](app, input);
