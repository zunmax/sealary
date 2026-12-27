import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { commit, pointToBytes, toBytes32BE } from "stellar-confidential-token-sdk";

import { merge } from "../account/account";
import { ownAuditor } from "../account/auditor";
import { auditorSecret, type AccountSecrets } from "../account/keys";
import { claimLists } from "../salaries/claim";
import { openingKeys, readingKeyFor } from "../salaries/reading-key";
import { isAmount, openSalary, sealedFrom } from "../salaries/salary-key";
import { LOG_START, readSalaryLog } from "../salaries/salary-log";
import { returnReceipt } from "../salaries/salary-receipt";
import type { History } from "../stellar/events";
import { contractStruct, invokeAs, type Actor } from "../stellar/tx";
import type { Activity } from "./activity";

/** Whether the company may take the salary of `entry` back at `now`, in Unix seconds, provided its person never joined. */
export const isOldSalary = (
  { client: { deployment } }: History,
  { kind, at }: Activity,
  now: number,
): boolean => kind === "payroll" && at !== null && now >= at + deployment.takeBackAfter;

/** Moves a salary that the company of `secrets` paid back into its spendable balance. The token allows it only after a long
time, and while the person never joined. Everyone then sees who the salary was meant for, and not how much it was. */
export async function takeBackSalary(
  history: History,
  actor: Actor,
  secrets: AccountSecrets,
  { event, counterparty: person }: Pick<Activity, "event" | "counterparty">,
): Promise<void> {
  const { client } = history;
  const { entries, position } = await readSalaryLog(history, LOG_START);
  if (position.missing > 0)
    throw new Error("Sealary could not read all salaries yet. Try again in a minute.");
  const paid = entries.find(({ id }) => id === event);
  if (paid?.kind !== "salary" || !person) throw new Error("This entry is not a salary.");
  const opened = openingKeys(readingKeyFor(secrets.root, person))
    .map((key) => openSalary(key, sealedFrom(paid.sealed)))
    .find(({ amount }) => isAmount(amount));
  if (!opened) throw new Error("The keys of this account do not open the salary.");
  const { path } = (await claimLists(entries)).salaries.place(paid.index);
  /** Read last, so that access revoked in the meantime does not include this salary. */
  const { epoch } = await ownAuditor(client, secrets);
  const bytes = (value: Uint8Array) => xdr.ScVal.scvBytes(value);
  const salary = contractStruct({
    commitment: bytes(pointToBytes(commit(opened.amount, opened.blinding))),
    data: bytes(returnReceipt(secrets, auditorSecret(secrets.root, epoch), opened)),
    index: xdr.ScVal.scvU32(paid.index),
    paid_at: nativeToScVal(BigInt(paid.at), { type: "u64" }),
    path: xdr.ScVal.scvVec(path.map((node) => bytes(toBytes32BE(node)))),
    person: new Address(person).toScVal(),
    salt: bytes(toBytes32BE(opened.salt)),
  });
  const args = [new Address(secrets.address).toScVal(), salary];
  await invokeAs(client, actor, client.deployment.token, "take_back", args, "Taking it back");
  await merge(client, actor);
}
