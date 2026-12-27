import { emptyActivityLog, type ActivityLog } from "@sealary/sdk";
import type { AccountState } from "stellar-confidential-token-sdk";

/** The history after `saved`, and the private balance, once both give the same amounts. The balance was checked against
Stellar, but old events in the history come from Sealary's server, which could change them. Something that arrives
between the two reads needs a second look, and a history that still differs is read again from its start. */
export async function agreedActivity(
  saved: ActivityLog,
  readLog: (from: ActivityLog) => Promise<ActivityLog>,
  readState: () => Promise<AccountState>,
): Promise<{ log: ActivityLog; state: AccountState }> {
  let log = saved;
  for (const isLast of [false, false, true]) {
    const [next, state] = await Promise.all([
      readLog(isLast ? emptyActivityLog() : log),
      readState(),
    ]);
    if (next.spendable === state.spendable.v && next.receiving === state.receiving.v)
      return { log: next, state };
    log = next;
  }
  throw new Error(
    "The history that Sealary's server sent does not add up to your private balance, so it is not shown. Try again in a minute.",
  );
}
