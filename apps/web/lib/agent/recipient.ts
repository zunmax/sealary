import { feeWallet } from "@sealary/sdk";
import { formatDay, localDay } from "@/lib/calendar";
import type { AgentApp, Plan } from "./app";

/** Private movements whose other side is someone the user chose to pay. */
const PAID_KINDS = new Set(["withdraw", "sent", "payroll", "agent_payment"]);

/** The characters at each end of an address that people compare; a copycat address is made to match them. */
const COMPARED = 4;
const looksLike = (a: string, b: string) =>
  a !== b &&
  a.slice(0, COMPARED) === b.slice(0, COMPARED) &&
  a.slice(-COMPARED) === b.slice(-COMPARED);

/** The addresses the user knows, each with what it is to them. */
function knownAddresses({ session, company }: AgentApp): Map<string, string> {
  const known = new Map(
    Object.entries(company.names)
      .filter(([address]) => address !== company.id)
      .map(([address, name]) => [address, `${name}, on your payroll`]),
  );
  known.set(feeWallet(session.secrets).publicKey(), "Your own wallet for network fees");
  known.set(session.address, "Your own wallet");
  known.set(session.accountId, "Your own private account");
  return known;
}

/** Every address the user sent money to, with when it last was, in Unix seconds; `null` when Stellar no longer tells.
Money that came in does not count, because anyone can send some to make their address look familiar. */
function paidAddresses({ session }: AgentApp): Map<string, number | null> {
  const paid = new Map<string, number | null>();
  const sent = [
    ...session.activity.filter(({ kind }) => PAID_KINDS.has(kind)),
    ...session.publicActivity.filter(({ kind }) => kind === "sent"),
  ];
  for (const { counterparty, at } of sent) {
    if (!counterparty) continue;
    const latest = Math.max(paid.get(counterparty) ?? 0, at ?? 0);
    paid.set(counterparty, latest || null);
  }
  return paid;
}

/** What the user knows the address as that `address` looks like without being it; `null` when it looks like none. */
export function copiedAddress(app: AgentApp, address: string): string | null {
  const known = knownAddresses(app);
  const copied = [...known.keys(), ...paidAddresses(app).keys()].find((other) =>
    looksLike(address, other),
  );
  return copied === undefined ? null : (known.get(copied) ?? "you paid it before");
}

/** What an approval says about an address that money goes to, so that a new or a copycat one stands out. Throws for the
payroll contract, which cannot send back what it is sent. */
export function recipientFact(app: AgentApp, address: string): Plan["facts"][number] {
  if (address === app.company.id)
    throw new Error("This is the company's payroll contract. Money sent to it would be lost.");
  const label = "Recipient";
  const name = knownAddresses(app).get(address);
  if (name) return { label, value: name };
  const lastPaid = paidAddresses(app).get(address);
  if (lastPaid !== undefined)
    return {
      label,
      value: lastPaid
        ? `You sent money there before, last on ${formatDay(localDay(new Date(lastPaid * 1000)))}.`
        : "You sent money there before.",
    };
  const copied = copiedAddress(app, address);
  return {
    label,
    value: copied
      ? `New address. It is almost the same as one you know (${copied}), but it is a different one.`
      : "New address. You have never sent money there.",
  };
}
