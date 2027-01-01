import { MAX_NAME_LENGTH, MAX_ROLE_LENGTH, visibleText, type PersonInfo } from "@sealary/sdk";
import { parseUsdc } from "@/lib/format";
import { isAccountAddress, isWalletAddress } from "./address";
import type { Company } from "./company";

/** The monthly salaries an employee can have, in stroops: 0.01 to 1,000,000 cUSDC. */
const MIN_SALARY = 100_000n;
const MAX_SALARY = 10_000_000_000_000n;

export type DetailErrors = { name?: string; salary?: string; account?: string };

/** What was typed or imported for someone. An empty `account` is one that they did not tell the company. */
export type DetailTexts = { name: string; role: string; salary: string; account: string };

/** `name` in the form in which two names that look the same are equal. Unicode can write "é" as one character or as two. */
export const comparableName = (name: string): string => name.normalize("NFKC").toLowerCase();

/** Checks `text`, and returns it as the directory stores it. */
export function checkDetails(text: DetailTexts): { errors: DetailErrors; info: PersonInfo } {
  const name = visibleText(text.name);
  const salary = parseUsdc(text.salary);
  const account = text.account.trim() || null;
  const errors: DetailErrors = {};
  if (name.length < 2 || name.length > MAX_NAME_LENGTH)
    errors.name = `Enter a name of 2 to ${MAX_NAME_LENGTH} characters.`;
  if (salary === null || salary < MIN_SALARY || salary > MAX_SALARY)
    errors.salary = "Enter a monthly amount between 0.01 and 1,000,000.";
  if (account !== null && !isAccountAddress(account))
    errors.account = "Enter the private address from their Wallet page. It starts with C.";
  return {
    errors,
    info: {
      name,
      role: visibleText(text.role, MAX_ROLE_LENGTH) || "Team member",
      salary: salary ?? 0n,
      account,
    },
  };
}

/** Why `address` cannot be added to the payroll; `undefined` when it can. */
export function payAddressError(address: string, company: Company): string | undefined {
  if (!isWalletAddress(address))
    return "Enter the address of the employee's Stellar wallet. It starts with G.";
  return company.people[address] ? "This address is already on the payroll." : undefined;
}
