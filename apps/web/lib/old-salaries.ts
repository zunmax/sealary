import { isOldSalary, takeBackSalary, type Activity, type History } from "@sealary/sdk";
import { hasNotJoined, type KeyState } from "./key-state";
import type { App, Progress } from "./payroll-run";

/** Taking one salary back and making it spendable. */
const TRANSACTIONS = 2;

/** The same for equal salaries of one person. */
const matchKey = ({ counterparty, amount }: Activity) => `${counterparty} ${amount}`;

/** The salaries in the company's `activity` that it may take back at `now`, in Unix seconds, oldest first: paid long ago, to
people who never signed in, and not taken back yet. */
export function oldSalaries(
  history: History,
  activity: Activity[],
  keyState: (person: string) => KeyState | undefined,
  now: number,
): Activity[] {
  const returned = activity.filter(({ kind }) => kind === "salary_returned").map(matchKey);
  return activity.filter((entry) => {
    if (!isOldSalary(history, entry, now)) return false;
    const at = returned.indexOf(matchKey(entry));
    if (at >= 0) {
      returned.splice(at, 1);
      return false;
    }
    return entry.counterparty !== null && hasNotJoined(keyState(entry.counterparty));
  });
}

/** The oldest of `salaries` with the same person and amount as `salary`. {@link oldSalaries} takes it that equal salaries were
returned in this order. */
export const oldestEqual = (salaries: Activity[], salary: Activity): Activity =>
  salaries.find((other) => matchKey(other) === matchKey(salary)) ?? salary;

/** Returns `salary`, one of {@link oldSalaries}, to the company's private balance. */
export async function takeBack(
  { session, company }: App,
  salary: Activity,
  progress: Progress,
): Promise<void> {
  progress("Checking the gas balance");
  await company.prepareFees(TRANSACTIONS);
  progress("Taking it back");
  await takeBackSalary(session.history, session.actor, session.secrets, salary);
}
