import {
  MAX_COMPANY_LENGTH,
  contractExists,
  deployPayroll,
  visibleText,
  type Activity,
  type Directory,
  type PersonInfo,
} from "@sealary/sdk";
import { refuseBudgetPayees } from "./agent-budget";
import type { App, Progress } from "./payroll-run";
import type { Company } from "./stellar/company";
import { prover } from "./stellar/provers";

/** Someone to save in the directory, by the address of their Stellar wallet. */
export type EmployeeEntry = { id: string; info: PersonInfo };

/** A name for every address of `people` that a company knows: their wallets, and the Sealary accounts they told it. */
export function namesOf(people: Directory["people"]): Record<string, string> {
  const names: Record<string, string> = {};
  for (const [wallet, { name, account }] of Object.entries(people)) {
    names[wallet] = name;
    if (account) names[account] = name;
  }
  return names;
}

/** Everyone the company ever paid a salary, by their Stellar address, also those who are no longer on the payroll. */
export const everPaid = (activity: Activity[]): Set<string> =>
  new Set(
    activity.flatMap(({ kind, counterparty }) =>
      kind === "payroll" && counterparty ? [counterparty] : [],
    ),
  );

/** Adds people to the directory, all of them in one transaction. */
export async function saveEmployees(
  company: Company,
  entries: EmployeeEntry[],
  progress: Progress,
): Promise<void> {
  progress("Saving the details");
  await company.updateDirectory((d) => ({
    ...d,
    people: { ...d.people, ...Object.fromEntries(entries.map(({ id, info }) => [id, info])) },
  }));
}

/** Saves what differs between `before`, the details that were shown, and `after`. The rest stays as the directory holds
it now, since another device can have changed it in the meantime. */
export async function editEmployee(
  { session, company }: App,
  id: string,
  before: PersonInfo,
  after: PersonInfo,
  progress: Progress,
): Promise<void> {
  const changed = Object.fromEntries(
    Object.entries(after).filter(([field, value]) => value !== before[field as keyof PersonInfo]),
  );
  progress("Saving the details");
  if (after.account !== before.account) await refuseBudgetPayees(session, [before.account]);
  await company.updateDirectory((d) => {
    const current = d.people[id];
    if (!current)
      throw new Error(`${before.name} was removed from the payroll on another device or tab.`);
    return { ...d, people: { ...d.people, [id]: { ...current, ...changed } } };
  });
}

export async function removeEmployees(
  { session, company }: App,
  ids: string[],
  progress: Progress,
): Promise<void> {
  progress("Removing the details");
  await refuseBudgetPayees(
    session,
    ids.map((id) => company.people[id]?.account ?? null),
  );
  await company.updateDirectory((d) => ({
    ...d,
    people: Object.fromEntries(Object.entries(d.people).filter(([id]) => !ids.includes(id))),
  }));
}

/** Whether the open run still has to pay `person`, who cannot be removed until then: the run shows their name from the directory. */
export const isDueInRun = (company: Company, person: string): boolean =>
  company.openPayees.some(({ employee, isPaid }) => !isPaid && employee === person);

/** The company name as it is saved, or `null` when it is too short or too long. */
export function companyName(text: string): string | null {
  const name = visibleText(text);
  return name.length >= 1 && name.length <= MAX_COMPANY_LENGTH ? name : null;
}

/** Names the company in its encrypted directory, then creates the payroll contract, which registers as a confidential
account in the same transaction. A saved name is kept, so a setup that stopped halfway continues where it left off. */
export async function createCompany(
  { session, company }: App,
  name: string | null,
  progress: Progress,
): Promise<void> {
  const { client, actor, secrets } = session;
  if (company.name === null && name !== null) {
    progress("Saving the name");
    await company.updateDirectory((d) => ({ ...d, company: name }));
  }
  if (!(await contractExists(client, company.id))) {
    progress("Creating the payroll contract");
    await deployPayroll(client, actor.signer, secrets, await prover("register"));
  }
}
