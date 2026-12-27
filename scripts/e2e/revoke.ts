/** The employer revokes the accountant, which rotates to a new auditor epoch, and sends a private payment afterwards that
only the current key can read; the audit firm's grant is re-sealed and still reads old and new activity. */
import {
  auditTransferSenderChannel,
  fetchEvents,
  type TransferEvent,
} from "stellar-confidential-token-sdk";
import {
  amountWithAnyKey,
  auditorSecret,
  grantIsCurrent,
  listGrants,
  loadDirectory,
  ownAuditor,
  readBooks,
  readDirectory,
  receivedGrant,
  revokeAccess,
  transfer,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, given, rejects, step, throws } from "./checks";
import type { Deposit } from "./deposit";
import type { PayrollSetup } from "./payroll";
import type { SharedBooks } from "./shared-books";
import { USDC, type World } from "./setup";

export async function verifyRevoke(
  world: World,
  ctx: Accounts & Deposit & PayrollSetup & SharedBooks,
): Promise<void> {
  const { client, history, summary, provers, B } = world;
  const { eActor, eSecrets, EC, eEngine, BC, fromLedger, payrollId } = ctx;
  const { accCode, accKeys, firmKeys, accGrant, booksWant } = ctx;

  console.log("\nrevoke:");
  await step("employer revoked the accountant in one transaction", () =>
    revokeAccess(client, eActor, eSecrets, accCode),
  );
  check("the account moved to auditor epoch 1", (await ownAuditor(client, eSecrets)).epoch === 1);
  check(
    "the accountant's grant is gone from the chain",
    (await receivedGrant(client, EC, accKeys)) === null,
  );
  check(
    "a copy the accountant kept is no longer current",
    !(await grantIsCurrent(client, accGrant)),
  );
  await rejects("books refuse the old grant", /withdrawn/, () => readBooks(history, accGrant));
  await throws("the old notes key cannot open the re-encrypted directory", () =>
    readDirectory(client, EC, (epoch) => (epoch === accGrant.epoch ? accGrant.notesKey : null)),
  );
  check(
    "the owner's grant list keeps only the audit firm",
    (await listGrants(client, eSecrets)).map((g) => g.label).join() === "Audit firm",
  );
  await step("running revoke again does not rotate twice", () =>
    revokeAccess(client, eActor, eSecrets, accCode),
  );
  check("still at epoch 1", (await ownAuditor(client, eSecrets)).epoch === 1);

  await rejects(
    "sending to a payroll contract is refused, since the money would be lost",
    /payroll or agent budget contract cannot be paid/,
    () => transfer(client, eActor, eEngine, eSecrets, payrollId, USDC(1), provers.transfer),
  );
  await step("employer sent bob's account 2 USDC privately after the revoke", () =>
    transfer(client, eActor, eEngine, eSecrets, BC, USDC(2), provers.transfer),
  );
  const firmGrant = given(await receivedGrant(client, EC, firmKeys), "the audit firm's grant");
  check(
    "the audit firm's grant was re-sealed for epoch 1",
    firmGrant.epoch === 1 && (await grantIsCurrent(client, firmGrant)),
  );
  const firmBooks = await readBooks(history, firmGrant);
  check(
    "the audit firm reads old and new activity",
    summary(firmBooks) === `${booksWant} sent:${USDC(2)}:${BC}`,
    summary(firmBooks),
  );
  const { events } = await fetchEvents(client, { startLedger: fromLedger });
  const afterRevoke = given(
    events.find((ev): ev is TransferEvent => ev.type === "transfer" && ev.from === EC),
    "the payment after the revoke",
  );
  await throws("the revoked keys cannot read the new payment", () =>
    amountWithAnyKey(
      accGrant.auditorSecrets,
      (k) => auditTransferSenderChannel(k, afterRevoke).amount,
    ),
  );
  check(
    "the current key reads it",
    auditTransferSenderChannel(auditorSecret(eSecrets.root, 1), afterRevoke).amount === USDC(2),
  );
  check(
    "the directory is now sealed for epoch 1 and still reads for the owner",
    (await loadDirectory(client, eSecrets))?.people[B]?.name === "Bob Example",
  );
}
