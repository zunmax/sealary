/** The employer grants an accountant and an audit firm access; each reads the company's books and the names behind the
addresses, and a stranger's keys find nothing. */
import {
  accessKeysFromRoot,
  encodeAccessCode,
  grantAccess,
  listGrants,
  readBooks,
  readDirectory,
  receivedGrant,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, given, step } from "./checks";
import type { PayrollSetup } from "./payroll";
import { SALARY_FEE, USDC, type World } from "./setup";

export type SharedBooks = Awaited<ReturnType<typeof verifySharedBooks>>;

export async function verifySharedBooks(world: World, ctx: Accounts & PayrollSetup) {
  const { unlock, accountant, auditorFirm, client, history, summary, E, A, B } = world;
  const { eActor, eSecrets, EC, payrollId } = ctx;

  console.log("\nshared books:");
  const accKeys = accessKeysFromRoot((await unlock(accountant)).accountRoot);
  const firmKeys = accessKeysFromRoot((await unlock(auditorFirm)).accountRoot);
  const accCode = encodeAccessCode(accKeys);
  const firmCode = encodeAccessCode(firmKeys);
  check(
    "access codes re-derive from the holder's wallet",
    encodeAccessCode(accessKeysFromRoot((await unlock(accountant)).accountRoot)) === accCode,
  );
  await step("employer granted the accountant access", () =>
    grantAccess(client, eActor, eSecrets, accCode, "Accountant"),
  );
  await step("employer granted the audit firm access", () =>
    grantAccess(client, eActor, eSecrets, firmCode, "Audit firm"),
  );
  check(
    "the owner's grant list shows both",
    (await listGrants(client, eSecrets)).map((g) => g.label).join() === "Accountant,Audit firm",
  );
  const accGrant = await step("the accountant found and opened their grant", async () =>
    given(await receivedGrant(client, EC, accKeys), "the accountant's grant"),
  );
  const booksWant = [
    `deposit:${USDC(20)}:${E}`,
    `escrow:${USDC(5.6)}:${payrollId}`,
    `payroll_fee:${2n * SALARY_FEE}:-`,
    `payroll:${USDC(3)}:${A}`,
    `payroll:${USDC(1.5)}:${B}`,
    `returned:${USDC(0.7)}:${payrollId}`,
  ].join(" ");
  const accBooks = await readBooks(history, accGrant);
  check(
    "the accountant reads the employer's books, with the employee behind each salary",
    summary(accBooks) === booksWant,
    summary(accBooks),
  );
  const accDirectory = await readDirectory(client, EC, (epoch) =>
    epoch === accGrant.epoch ? accGrant.notesKey : null,
  );
  check(
    "the accountant reads the names behind the addresses",
    accDirectory?.people[A]?.name === "Alice Example",
  );
  check(
    "a stranger's access keys find no grant",
    (await receivedGrant(
      client,
      EC,
      accessKeysFromRoot(crypto.getRandomValues(new Uint8Array(64))),
    )) === null,
  );

  return { accCode, accKeys, firmKeys, accGrant, booksWant };
}
