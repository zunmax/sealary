import type { Side } from "@/lib/nav";
import type { useSession } from "@/lib/stellar/session";

/** Where the person is on the way to using Sealary: looking for a wallet, no wallet, connected but not signed in, reading
the chain, signed in without the setup that their side needs, about to use the wallet that gets their salaries as a
company, or ready. */
export type Readiness =
  "checking" | "disconnected" | "locked" | "reading" | "missing" | "unlinked" | "ready";

export function readiness(
  session: Pick<
    ReturnType<typeof useSession>,
    "status" | "address" | "account" | "joined" | "secrets" | "actor" | "isLinked"
  >,
  side: Side,
): Readiness {
  const { status, address, account, joined, secrets, actor, isLinked } = session;
  if (status === "loading") return "checking";
  if (status === "disconnected") return "disconnected";
  if (!secrets || !address) return "locked";
  /** An accountant only opens ledgers shared with them, which needs the keys but no account. */
  if (side === "accountant") return "ready";
  const hasJoined = Boolean(joined?.codes[address]);
  if (side === "employer") {
    /** The wallet of a company pays for its account in public. One account serves both sides, so this would show whose the
    salaries in it are. */
    if (account === null && hasJoined && isLinked === false) return "unlinked";
    if (account && isLinked === false) return "unlinked";
    const canHaveSalaries = hasJoined || (account && joined?.missing !== 0);
    if (canHaveSalaries && isLinked === null) return "reading";
    if (account === null) return "missing";
    return actor ? "ready" : "reading";
  }
  /** An employee needs to have joined, and their first salary brings them an account. Whoever has one was set up before, so
  they need not wait for the list of everyone who joined. */
  if (joined?.missing === 0 && !hasJoined) return "missing";
  /** Without an actor, the account or its post-quantum setting is still being read. */
  return actor && (account || joined) ? "ready" : "reading";
}
