"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
  DEPLOYMENT,
  PayrollClient,
  TESTNET,
  contractExists,
  feeBudget,
  feeWallet,
  loadDirectory,
  payrollAddress,
  readRunNote,
  topUpFeeWallet,
  updateDirectory,
  type AccountSecrets,
  type DirectoryEdit,
  type LoadedDirectory,
  type PersonInfo,
  type Run,
  type RunPayment,
} from "@sealary/sdk";
import { namesOf } from "@/lib/employees";
import type { KeyState } from "@/lib/key-state";
import { explain } from "./errors";
import { holdsRun } from "./keeper";
import { useSession } from "./session";
import { useKeyPassing } from "./use-key-passing";
import { WATCH_MS, useLatestRead } from "./use-latest-read";

/** One salary of the open run. */
export type RunPayee = RunPayment & { isPaid: boolean };

/** The run that is not closed yet. `isHeld` says whether the scheduler has its payments; `null` when the run is not
scheduled, or the scheduler did not answer. */
export type UnpaidRun = Run & { isHeld: boolean | null };

/** What the chain says about one payroll contract, and the company's decrypted directory. */
type ChainData = {
  /** The unlocked wallet this was read for. */
  secrets: AccountSecrets;
  isDeployed: boolean;
  isRegistered: boolean;
  /** Newest first. */
  runs: Run[];
  escrow: bigint | null;
  openPayees: RunPayee[];
  /** As in {@link UnpaidRun}, for the newest run. */
  isHeld: boolean | null;
  /** `null` before anything was saved. */
  directory: LoadedDirectory | null;
};

export type Company = {
  /** The payroll contract the account's fee wallet deploys, known before it is deployed; `null` while locked. */
  id: string | null;
  payroll: PayrollClient | null;
  /** `undefined` while locked or loading. */
  isDeployed: boolean | undefined;
  /** Whether the payroll contract is a registered confidential account. */
  isRegistered: boolean;
  /** From the encrypted directory; `null` while locked or unnamed. */
  name: string | null;
  /** The people in the encrypted directory, by their Stellar wallet; the chain keeps no roster. */
  roster: string[];
  /** How far the key to what the company pays this person is; `undefined` until read. */
  keyState(id: string): KeyState | undefined;
  /** A name for the wallet and the known Sealary account of everyone in `roster`, and for the payroll contract itself. */
  names: Record<string, string>;
  /** Newest first. */
  runs: Run[];
  /** The run that is not closed yet, if any. */
  openRun: UnpaidRun | null;
  /** What is left of the escrow, read with the payroll's keys; `null` when nothing is escrowed or keys are locked. */
  escrow: bigint | null;
  /** Whom the open run pays; empty when no run is open. */
  openPayees: RunPayee[];
  /** What the encrypted directory says about each person. */
  people: Record<string, PersonInfo>;
  /** Of the directory that `people` was read from. A new run opens only while it is still the newest one. */
  directoryHash: Uint8Array | undefined;
  /** The details of someone in `roster`; throws for anyone else. */
  person(id: string): PersonInfo;
  /** Tops up the fee wallet from the connected wallet, which is then asked to approve, when it is short of the fees of
  `transactions` that pay `salaries` in total, and of `extra` stroops to send on. */
  prepareFees(transactions: number, needs?: { salaries?: number; extra?: bigint }): Promise<void>;
  /** Applies `edit` to the directory the chain holds now and stores the result encrypted, in one transaction. */
  updateDirectory(edit: DirectoryEdit): Promise<void>;
  /** Why the last read failed, in plain words; what was read before it still shows. */
  error: string | null;
  /** Re-reads the company and the session, since what a run does changes both. */
  refresh(): Promise<unknown>;
};

/** The company of an unlocked Sealary account, whose payroll contract is known even before it is deployed. */
export type ReadyCompany = Company & { id: string; payroll: PayrollClient };

/** False while locked. */
export const canRunPayroll = (company: Company): company is ReadyCompany =>
  company.id !== null && company.payroll !== null;

const CompanyContext = createContext<Company | null>(null);

/** The payees of the open `run`, as its encrypted note lists them; `null` when it changed since it was read, or when the
note belongs to another run. */
async function payeesOf(
  payroll: PayrollClient,
  run: Run,
  { runId, payments }: { runId: number; payments: RunPayment[] },
): Promise<RunPayee[] | null> {
  const payees = await payroll.payees(run.id);
  if (runId !== run.id || payees?.length !== payments.length) return null;
  /** The note is in the order of the payee list. */
  return payments.map((payment, i) => ({ ...payment, isPaid: payees[i]?.isPaid ?? false }));
}

/** How often the company is read before a run that never fits its note counts as a wrong answer of the server. */
const READ_ATTEMPTS = 3;

async function readChain(
  payroll: PayrollClient,
  secrets: AccountSecrets,
  attempt = 1,
): Promise<ChainData> {
  const { client, id } = payroll;
  const [directory, isDeployed] = await Promise.all([
    loadDirectory(client, secrets),
    contractExists(client, id),
  ]);
  const chain: ChainData = {
    secrets,
    isDeployed,
    isRegistered: false,
    runs: [],
    escrow: null,
    openPayees: [],
    isHeld: null,
    directory,
  };
  if (!isDeployed) return chain;
  const [runs, note, isRegistered] = await Promise.all([
    payroll.runs(),
    readRunNote(client, secrets),
    client.isRegistered(id),
  ]);
  chain.runs = runs.reverse();
  chain.isRegistered = isRegistered;
  const [newest] = chain.runs;
  if (!newest || newest.isClosed || !note) return chain;
  const [payees, escrow, isHeld] = await Promise.all([
    payeesOf(payroll, newest, note),
    payroll.escrow(secrets),
    newest.isScheduled ? holdsRun(id, newest.id) : null,
  ]);
  if (payees) return { ...chain, openPayees: payees, escrow, isHeld };
  if (attempt === READ_ATTEMPTS)
    throw new Error("Stellar did not return the list of the open run. Try again in a minute.");
  return readChain(payroll, secrets, attempt + 1);
}

export function CompanyProvider({ children }: { children: React.ReactNode }) {
  const { client, account, signer, actor, secrets, refresh: refreshSession } = useSession();
  const hasAccount = Boolean(account);
  const fees = secrets ? feeWallet(secrets).publicKey() : null;
  const id = fees ? payrollAddress(fees, DEPLOYMENT.token, TESTNET.passphrase) : null;
  const payroll = useMemo(() => (id ? new PayrollClient(client, id) : null), [client, id]);
  const [chain, setChain] = useState<ChainData | null>(null);
  const [failure, setFailure] = useState<{ secrets: AccountSecrets | null; text: string } | null>(
    null,
  );

  /** The encrypted directory is in the account's storage. Nothing is read before the account exists or while locked: the
  roster and the company name would come back empty and look like a company with no employees. */
  const read = useCallback(
    async () => (payroll && hasAccount && secrets ? readChain(payroll, secrets) : null),
    [hasAccount, payroll, secrets],
  );

  const apply = useCallback((next: ChainData | null) => {
    if (!next) return;
    setChain(next);
    setFailure(null);
  }, []);

  const fail = useCallback((e: unknown) => setFailure({ secrets, text: explain(e) }), [secrets]);

  const reread = useLatestRead(read, apply, fail, WATCH_MS);
  const refresh = useCallback(
    () => Promise.all([reread(), refreshSession()]),
    [reread, refreshSession],
  );

  const prepareFees: Company["prepareFees"] = async (
    transactions,
    { salaries, extra = 0n } = {},
  ) => {
    if (!signer || !secrets) throw new Error("Sign in first.");
    const budget = feeBudget(transactions, salaries) + extra;
    await topUpFeeWallet(client, signer, feeWallet(secrets).publicKey(), budget);
  };

  const editDirectory: Company["updateDirectory"] = async (edit) => {
    if (!actor || !secrets) throw new Error("Sign in first.");
    await updateDirectory(client, actor, secrets, edit);
  };

  /** Data and errors read with an earlier wallet's keys are never shown for the current one. */
  const current = chain && chain.secrets === secrets ? chain : null;
  const error = failure && failure.secrets === secrets ? failure.text : null;
  const keyState = useKeyPassing(current?.directory ?? null);
  const people = current?.directory?.people ?? {};
  const names = namesOf(people);
  const openRun = current?.runs.find((run) => !run.isClosed);
  if (id && current?.directory?.company) names[id] = current.directory.company;
  const value: Company = {
    id,
    payroll,
    isDeployed: current?.isDeployed,
    isRegistered: current?.isRegistered ?? false,
    name: current?.directory?.company || null,
    roster: Object.keys(people),
    keyState,
    names,
    runs: current?.runs ?? [],
    openRun: openRun ? { ...openRun, isHeld: current?.isHeld ?? null } : null,
    escrow: current?.escrow ?? null,
    openPayees: current?.openPayees ?? [],
    people,
    directoryHash: current?.directory?.hash,
    person: (id) => {
      const info = people[id];
      if (!info) throw new Error("This person is no longer on the payroll.");
      return info;
    },
    prepareFees,
    updateDirectory: editDirectory,
    error,
    refresh,
  };
  return <CompanyContext value={value}>{children}</CompanyContext>;
}

export function useCompany(): Company {
  const company = useContext(CompanyContext);
  if (!company) throw new Error("useCompany must be used inside CompanyProvider.");
  return company;
}

/** The company behind a `CompanyGate`. */
export function useReadyCompany(): ReadyCompany {
  const company = useCompany();
  if (!canRunPayroll(company))
    throw new Error("useReadyCompany must be used behind a CompanyGate.");
  return company;
}
