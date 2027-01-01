import { privateReference, type Roots, type SalaryLog } from "@sealary/sdk";
import { formatStroops, parseUsdc } from "@/lib/format";
import type { Side } from "@/lib/nav";
import type { App, Progress } from "@/lib/payroll-run";
import { isStellarAddress } from "@/lib/stellar/address";
import { canRunPayroll, type Company, type ReadyCompany } from "@/lib/stellar/company";
import { isReady, type ReadySession, type UnlockedSession } from "@/lib/stellar/session";

/** What an agent's tools work with once the keys are unlocked: the account as it was just read from the chain. */
export type UnlockedApp = {
  session: UnlockedSession;
  company: Company;
  side: Side;
  /** Whether the owner lets agents only read. */
  isReadOnly: boolean;
  /** Whether the owner lets agents see names, roles and private amounts. */
  canSeeDetails: boolean;
  /** Reads the salaries that companies paid to the user as an employee. */
  salaries(): Promise<SalaryLog>;
};

/** The same for a private account that is set up, which most tools need. */
export type AgentApp = UnlockedApp & { session: ReadySession };

/** Said in place of the reason, which can hold words of another service that an agent might follow. */
export const READ_FAILED =
  "Sealary shows the user why. Try again in a moment, and change nothing to fix it.";

/** Whether the account, its public history or the payroll could not be read the last time. */
export const hasFailedRead = ({ session, company }: UnlockedApp): boolean =>
  (session.syncError ?? session.historyError ?? company.error) !== null;

/** Throws while the owner lets agents only read. */
export function needChanges({ isReadOnly }: UnlockedApp): void {
  if (isReadOnly)
    throw new Error(
      "The user lets agents only read, so nothing was done and they were not asked. They can turn off Read only on the AI agents page. Do not try again before they say they did.",
    );
}

/** Throws unless the private account is set up. */
export function needAccount(app: UnlockedApp): AgentApp {
  const { session } = app;
  if (!isReady(session))
    throw new Error(
      "The user has no Sealary account yet. Ask them to finish signing in on the Sealary page first.",
    );
  return { ...app, session };
}

/** Throws for an employee whose private account does not exist yet. It takes shielded USDC, and keeps what sharing and
post-quantum protection need. */
export function needCreatedAccount({ account }: ReadySession): void {
  if (!account)
    throw new Error(
      "The user has no private account yet. add_salaries creates it when their first salary is waiting.",
    );
}

/** What the note of a plan says when approving it leads to a signature in the wallet. */
export const WALLET_SIGNS = "Your wallet asks for your signature next.";

/** A change an agent asked for, checked and ready. The owner sees everything here but `run` before approving it. */
export type Plan = {
  title: string;
  /** What the approving button says. */
  approve: string;
  facts: { label: string; value: string }[];
  /** The people it is about, with what each one gets; an `address` is shown in full. */
  people?: { name: string; detail: string; amount?: string; address?: string }[];
  /** What to know before approving. */
  note?: string;
  run(progress: Progress): Promise<Record<string, unknown> | void>;
};

/** Private amounts always carry this unit, which is how `hidePrivate` finds them. */
export const cusdc = (stroops: bigint) => `${formatStroops(stroops)} cUSDC`;
/** Amounts that anyone can know, such as public money and Sealary's prices, which are not hidden from agents. */
export const usdc = (stroops: bigint) => `${formatStroops(stroops)} USDC`;
export const xlm = (stroops: bigint) => `${formatStroops(stroops)} XLM`;

export const people = (n: number) => (n === 1 ? "1 employee" : `${n} employees`);

/** Reads an amount an agent typed; `all` is what "all" means here. */
export function amountOf(text: string, all?: bigint): bigint {
  const amount = all !== undefined && text.trim().toLowerCase() === "all" ? all : parseUsdc(text);
  if (!amount)
    throw new Error(
      all === 0n
        ? "There is nothing there to move."
        : "This is not an amount. Use a number above zero with up to 7 decimals.",
    );
  return amount;
}

export function addressOf(text: string): string {
  const address = text.trim();
  if (!isStellarAddress(address))
    throw new Error("This is not a Stellar address. It starts with C or G and has 56 characters.");
  return address;
}

/** What agents call an employee. */
export const personRef = (secrets: Roots, id: string) => `@p-${privateReference(secrets, id)}`;

/** What agents call an accountant, made from the access code that the ledger is shared with. */
export const accountantRef = (secrets: Roots, code: string) =>
  `@a-${privateReference(secrets, code)}`;

/** What agents that may not see details call a payment, whose id would lead to it on Stellar. */
export const paymentRef = (secrets: Roots, id: string) => `@t-${privateReference(secrets, id)}`;

/** What the errors about employees are made from. */
type Employees = Pick<UnlockedApp, "session" | "company" | "canSeeDetails">;

/** Names an employee in an error. An agent that may not see names could otherwise learn whose reference is whose. */
export const nameInError = ({ company, canSeeDetails }: Employees, id: string) =>
  canSeeDetails ? company.person(id).name : "an employee";

/** Finds an employee by reference, address or name; `null` when there is none, and an error when several match. The errors
never repeat `text` to an agent that may not see names, because hiding the right ones in it would confirm them. */
export function matchEmployee(app: Employees, text: string): string | null {
  const { session, company, canSeeDetails } = app;
  const wanted = text.trim().toLowerCase();
  const refOf = (id: string) => personRef(session.secrets, id);
  const matches = company.roster.filter(
    (id) =>
      refOf(id) === wanted ||
      company.person(id).name.toLowerCase() === wanted ||
      id.toLowerCase() === wanted ||
      company.person(id).account?.toLowerCase() === wanted,
  );
  if (matches.length > 1)
    throw new Error(
      canSeeDetails
        ? `${matches.length} employees are named "${text}": ${matches.map(refOf).join(", ")}. Ask the user which one, then use the reference.`
        : "This could be more than one employee. Use a reference from list_employees.",
    );
  return matches[0] ?? null;
}

export function findEmployee(app: Employees, text: string): string {
  const person = matchEmployee(app, text);
  if (!person)
    throw new Error(
      `No employee on the payroll matches ${app.canSeeDetails ? `"${text}"` : "what you named"}. Call list_employees to see who is on it.`,
    );
  return person;
}

/** What an agent reads on the pages of an employee or accountant. Creating a company connects its wallet with the account for
everyone to see, and only the company pages warn about that. */
export const ON_COMPANY_PAGES =
  "A company is created on Sealary's company pages. Ask the user to open them and sign in there.";

/** The company, once it is known whether its payroll exists. Without an account that is never read. */
export function readCompany({ session, company }: AgentApp): ReadyCompany {
  if (company.isDeployed !== undefined && canRunPayroll(company)) return company;
  needCreatedAccount(session);
  throw new Error("The payroll could not be read yet. Try again in a moment.");
}

/** Throws unless the company can run payroll. */
export function needPayroll(app: AgentApp): AgentApp & App {
  const { side } = app;
  const company = readCompany(app);
  if (!company.isDeployed || !company.isRegistered)
    throw new Error(
      `The company payroll does not exist yet. ${side === "employer" ? "Create it with create_company first." : ON_COMPANY_PAGES}`,
    );
  return { ...app, company };
}
