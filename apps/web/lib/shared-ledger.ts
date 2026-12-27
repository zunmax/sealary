import { accessKeysFromRoot, readSharedBooks, type Activity, type Directory } from "@sealary/sdk";
import { namesOf } from "./employees";
import type { UnlockedSession } from "./stellar/session";

/** The ledger of an account that shared it: its movements, a name for each address in them, and the company's name. */
export type SharedLedger = {
  rows: Activity[];
  names: Record<string, string>;
  title: string | null;
};

/** A name for each address in a shared ledger: the payrolls it set money aside for, and the employees. */
function namesIn(rows: Activity[], { people, company }: Directory): Record<string, string> {
  const names = namesOf(people);
  if (company)
    for (const { kind, counterparty } of rows)
      if (kind === "escrow" && counterparty) names[counterparty] = company;
  return names;
}

/** Opens the ledger that the Sealary account `owner` shared with this wallet. */
export async function readSharedLedger(
  { history, secrets }: Pick<UnlockedSession, "history" | "secrets">,
  owner: string,
): Promise<SharedLedger> {
  const books = await readSharedBooks(
    history,
    owner,
    accessKeysFromRoot(secrets.accountRoot),
  ).catch((e: unknown) => {
    /** The network answers MissingValue when no contract, or no Sealary account, is at the address. */
    throw e instanceof Error && e.message.includes("MissingValue")
      ? new Error("There is no Sealary account at this address.")
      : e;
  });
  if (!books)
    throw new Error("This account has not shared its ledger with you, or it revoked your access.");
  return {
    rows: books.rows,
    names: books.directory ? namesIn(books.rows, books.directory) : {},
    title: books.directory?.company || null,
  };
}
