import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import {
  commit,
  parseContractErrorCode,
  pointToBytes,
  toBytes32BE,
} from "stellar-confidential-token-sdk";

import { merge } from "../account/account";
import { ownAuditor } from "../account/auditor";
import { auditorSecret, type AccountSecrets } from "../account/keys";
import { TOKEN_ERRORS, claimLists } from "../salaries/claim";
import { openingKeys, readingKeyFor } from "../salaries/reading-key";
import { isAmount, openSalary, sealedFrom } from "../salaries/salary-key";
import { LOG_START, readSalaryLog } from "../salaries/salary-log";
import { returnReceipt } from "../salaries/salary-receipt";
import type { History } from "../stellar/events";
import { SimulationError, contractStruct, invokeAs, type Actor } from "../stellar/tx";
import type { Activity } from "./activity";

/** Whether the company may take the salary of `entry` back at `now`, in Unix seconds, provided its person never joined. */
export const isOldSalary = (
  { client: { deployment } }: History,
  { kind, at }: Activity,
  now: number,
): boolean => kind === "payroll" && at !== null && now >= at + deployment.takeBackAfter;

/** How often a salary is looked up again after the list changed between the lookup and the call. */
const ATTEMPTS = 3;
/** The token's answer when the path to the salary does not lead to the list as it is now. */
const NOT_IN_LIST = 10;

/** Moves a salary that the company of `secrets` paid back into its spendable balance. The token allows it only after a long
time, and while the person never joined. Everyone then sees who the salary was meant for, and not how much it was. */
export async function takeBackSalary(
  history: History,
  actor: Actor,
  secrets: AccountSecrets,
  salary: Pick<Activity, "event" | "counterparty">,
): Promise<void> {
  const { client } = history;
  const { token } = client.deployment;
  for (let attempt = 1; ; attempt++) {
    const args = await takeBackArgs(history, secrets, salary);
    try {
      await invokeAs(client, actor, token, "take_back", args, "Taking it back");
      break;
    } catch (cause) {
      const isOutdated =
        cause instanceof SimulationError &&
        cause.contract === token &&
        parseContractErrorCode(cause.message) === NOT_IN_LIST;
      if (!isOutdated) throw cause;
      if (attempt === ATTEMPTS) throw new Error(TOKEN_ERRORS[8], { cause });
    }
  }
  await merge(client, actor);
}

/** The arguments of `take_back`, which hold only until the next salary is paid or taken back by anyone. */
async function takeBackArgs(
  history: History,
  secrets: AccountSecrets,
  { event, counterparty: person }: Pick<Activity, "event" | "counterparty">,
): Promise<xdr.ScVal[]> {
  const { entries, position } = await readSalaryLog(history, LOG_START);
  if (position.missing > 0)
    throw new Error("Sealary could not read all salaries yet. Try again in a minute.");
  const paid = entries.find(({ id }) => id === event);
  if (paid?.kind !== "salary" || !person) throw new Error("This entry is not a salary.");
  if (entries.some((entry) => entry.kind === "return" && entry.index === paid.index))
    throw new Error(TOKEN_ERRORS[NOT_IN_LIST]);
  const opened = openingKeys(readingKeyFor(secrets.root, person))
    .map((key) => openSalary(key, sealedFrom(paid.sealed)))
    .find(({ amount }) => isAmount(amount));
  if (!opened) throw new Error("The keys of this account do not open the salary.");
  const { path } = (await claimLists(entries)).salaries.place(paid.index);
  /** Read last, so that access revoked in the meantime does not include this salary. */
  const { epoch } = await ownAuditor(history.client, secrets);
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
  return [new Address(secrets.address).toScVal(), salary];
}
