"use client";

import { useCallback, useState } from "react";
import {
  syncSalaries,
  withReadingKey,
  type AccountSecrets,
  type History,
  type PassedKey,
  type Salary,
  type SalaryLog,
} from "@sealary/sdk";
import { isWaiting, salariesOutside } from "@/lib/salary-view";
import { explain } from "./errors";
import { salaryStore } from "./sealed-stores";
import { useSession } from "./session";
import { WATCH_MS, useLatestRead } from "./use-latest-read";

/** The read before the next one. They take turns, so that none saves over a reading key that another one added. */
let lastRead: Promise<unknown> = Promise.resolve();

/** Finds the salaries of the wallet behind `secrets`, looking only at what is new since the last complete read in this
browser. `passed` is a reading key that a company gave the person itself, which is kept when it opens a salary. */
export function readSalaries(
  history: History,
  secrets: AccountSecrets,
  passed?: PassedKey,
): Promise<SalaryLog> {
  const read = lastRead.then(async () => {
    const saved = await salaryStore.load(secrets);
    const start = passed ? withReadingKey(saved, passed) : saved;
    const log = await syncSalaries(history, secrets, start);
    const isOpened = log.salaries.some(({ company }) => company === passed?.company);
    if (passed && (log.missing > 0 || !isOpened))
      throw new Error(
        missingText(log) ??
          "This link opens no salary of the connected wallet. Connect the wallet whose address you gave your company, or ask them for your own link.",
      );
    if (log.missing === 0) await salaryStore.save(secrets, log);
    return log;
  });
  lastRead = read.catch(() => undefined);
  return read;
}

/** Said when the history that the servers sent is shorter than the one on Stellar. */
export const missingText = ({ missing }: SalaryLog): string | null =>
  missing === 0
    ? null
    : `Stellar has ${missing === 1 ? "1 more salary record" : `${missing.toLocaleString("en-US")} more salary records`} than Sealary could read, and yours may be among them. It looks again by itself.`;

export type Salaries = {
  /** Oldest first; `null` until read. */
  salaries: Salary[] | null;
  /** Those that are not in the account yet. */
  waiting: Salary[];
  /** How many salaries, of everyone, nobody has added yet; one that is added could be any of them. `null` until read. */
  unclaimed: number | null;
  /** Why some may be missing, in plain words. */
  error: string | null;
  reload(): Promise<void>;
  /** Opens the salaries of one company with the reading key from its salary link. */
  openWith(passed: PassedKey): Promise<void>;
};

const NONE: Salary[] = [];

/** The salaries that companies paid to the wallet, whether or not they are in its private account yet. */
export function useSalaries(): Salaries {
  const { history, secrets, accountId, state, activity } = useSession();
  const [read, setRead] = useState<{ secrets: AccountSecrets; log: SalaryLog } | null>(null);
  const [failure, setFailure] = useState<{ secrets: AccountSecrets; text: string } | null>(null);

  const load = useCallback(
    async () => (secrets ? { secrets, log: await readSalaries(history, secrets) } : null),
    [history, secrets],
  );
  const apply = useCallback((next: typeof read) => {
    setRead(next);
    setFailure(null);
  }, []);
  const fail = useCallback(
    (e: unknown) => setFailure(secrets && { secrets, text: explain(e) }),
    [secrets],
  );
  const reload = useLatestRead(load, apply, fail, WATCH_MS);

  /** What was read for an earlier wallet is never shown for the current one. */
  const log = read && read.secrets === secrets ? read.log : null;
  const failed = failure && failure.secrets === secrets ? failure.text : null;
  const outside = (salaries: Salary[]) =>
    state && accountId
      ? salariesOutside(salaries, activity, accountId)
      : salaries.filter(isWaiting);
  return {
    salaries: log?.salaries ?? null,
    waiting: log ? outside(log.salaries) : NONE,
    unclaimed: log?.unclaimed ?? null,
    error: failed ?? (log && missingText(log)),
    reload,
    openWith: async (passed) => {
      if (!secrets) throw new Error("Sign in first.");
      await readSalaries(history, secrets, passed);
      await reload();
    },
  };
}
