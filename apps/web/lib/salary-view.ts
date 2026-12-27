import type { Activity, Salary } from "@sealary/sdk";

export const isWaiting = ({ added }: Salary): boolean => added === null;

/** What `salaries` pay together, in stroops. */
export const totalOf = (salaries: Salary[]): bigint =>
  salaries.reduce((sum, { amount }) => sum + amount, 0n);

/** Everyone can see how many salaries an account adds in a row. Someone who pays an unusual number of tiny ones to a wallet
could find its account by that number, so only a few are added at once. */
export const MAX_ADDED_AT_ONCE = 3;

/** Which of the `waiting` salaries to add when the person did not choose: the oldest few from companies whose salaries they
added before or, for their first one, from the only company that paid them. */
export function suggestedSalaries(salaries: Salary[], waiting: Salary[]): Salary[] {
  const known = new Set(salaries.filter(({ added }) => added).map(({ company }) => company));
  const isFirst = known.size === 0 && new Set(waiting.map(({ company }) => company)).size === 1;
  return waiting.filter(({ company }) => isFirst || known.has(company)).slice(0, MAX_ADDED_AT_ONCE);
}

/** The `salaries` that the private balance of `account` does not hold yet. They are read apart from `activity`, the account's
own history, and either can be the newer one, so each salary counts as waiting until that history has it. */
export function salariesOutside(
  salaries: Salary[],
  activity: Activity[],
  account: string,
): Salary[] {
  const inBalance = activity.filter(({ kind }) => kind === "salary");
  const transactions = new Set(inBalance.map(({ txHash }) => txHash));
  const known = new Set(salaries.map(({ added }) => added?.txHash));
  /** Additions that the salaries do not show yet. Only their amount tells which salary each of them was. */
  const unmatched = inBalance.filter(({ txHash }) => !known.has(txHash)).map((a) => a.amount);
  return salaries.filter(({ added, amount }) => {
    if (added) return added.account === account && !transactions.has(added.txHash);
    const at = unmatched.indexOf(amount);
    if (at >= 0) unmatched.splice(at, 1);
    return at < 0;
  });
}

/** `activity` with the company that paid each added salary as its counterparty, which only the person's own list knows. */
export function withPayers(activity: Activity[], salaries: Salary[]): Activity[] {
  const payers = new Map(salaries.map(({ added, company }) => [added?.txHash, company]));
  return activity.map((a) =>
    a.kind === "salary" ? { ...a, counterparty: payers.get(a.txHash) ?? null } : a,
  );
}
