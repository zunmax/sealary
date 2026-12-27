import {
  PayrollClient,
  SealaryClient,
  storageKey,
  type AccountSecrets,
  type AgentActionName,
} from "@sealary/sdk";
import { z } from "zod";
import { writeStored } from "@/lib/use-stored";
import type { HistoryEntry, HistoryKind } from "@/lib/wallet-history";
import type { AgentApp } from "./app";

/** A transaction that an agent sent to pay someone, with the owner's approval. `isSchedule` means that it only scheduled
the salaries of a run, which the scheduler pays later in transactions of its own. */
const agentPayment = z.object({ hash: z.string(), isSchedule: z.boolean() });
type AgentPayment = z.infer<typeof agentPayment>;

/** The tools that pay someone. */
const PAYING_TOOLS: ReadonlySet<AgentActionName> = new Set<AgentActionName>([
  "pay_salaries",
  "schedule_salaries",
  "pay_open_run",
  "send_private_usdc",
  "withdraw",
]);

/** What a payment is in the history. The same transactions also hold other movements, such as XLM for network fees. */
const PAYMENT_KINDS: ReadonlySet<HistoryKind> = new Set<HistoryKind>(["payroll", "sent"]);

const MAX_KEPT = 2_000;

/** Where this browser keeps the payments of agents from the account of `secrets`. */
export const agentPaymentsKey = (secrets: AccountSecrets) => storageKey(secrets, "agent-payments");

/** Reads a saved list, newest first; a damaged one counts as empty. */
function parsePayments(stored: string | null): AgentPayment[] {
  try {
    return z.array(agentPayment).parse(JSON.parse(stored ?? "[]"));
  } catch {
    return [];
  }
}

/** `app` for one change that an agent asked for. When it pays someone, the browser remembers its transactions, which
look like the owner's own on Stellar. */
export function rememberPayments(app: AgentApp, tool: AgentActionName): AgentApp {
  if (!PAYING_TOOLS.has(tool)) return app;
  const { session, company } = app;
  const key = agentPaymentsKey(session.secrets);
  const client = new SealaryClient(session.client.deployment, session.client.network, (hash) => {
    const earlier = parsePayments(localStorage.getItem(key));
    const payment = { hash, isSchedule: tool === "schedule_salaries" };
    writeStored(key, JSON.stringify([payment, ...earlier].slice(0, MAX_KEPT)));
  });
  return {
    ...app,
    session: { ...session, client },
    company: { ...company, payroll: company.id ? new PayrollClient(client, company.id) : null },
  };
}

/** `entries`, newest first, with the payments marked that agents made according to the list `stored`. */
export function markAgentPayments(entries: HistoryEntry[], stored: string | null): HistoryEntry[] {
  const sent = new Map(parsePayments(stored).map(({ hash, isSchedule }) => [hash, isSchedule]));
  if (sent.size === 0) return entries;
  /** A run's payments come after the entry that set its total aside, so this goes from the oldest on. */
  let isScheduledByAgent = false;
  return [...entries]
    .reverse()
    .map((entry) => {
      const { kind, hash, direction } = entry;
      if (kind === "escrow") isScheduledByAgent = sent.get(hash) === true;
      const isByAgent =
        direction === "out" &&
        PAYMENT_KINDS.has(kind) &&
        (sent.has(hash) || (kind === "payroll" && isScheduledByAgent));
      return isByAgent ? { ...entry, isByAgent } : entry;
    })
    .reverse();
}
