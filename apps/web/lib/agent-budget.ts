import {
  BudgetClient,
  MAX_BUDGET_DAYS,
  agentFunding,
  budgetSlot,
  endBudget,
  feeWallet,
  fundAgent,
  newestBudgetSlot,
  returnAgentXlm,
  setBudget,
  type AgentBudget,
  type BudgetPerson,
  type BudgetSlot,
} from "@sealary/sdk";
import { nowSeconds } from "./calendar";
import type { App, Progress } from "./payroll-run";
import { prover } from "./stellar/provers";
import type { ReadySession } from "./stellar/session";

/** The last day a budget can end on, in days from today. It ends when that day does, which the end of summer time makes an
hour later. */
export const MAX_BUDGET_LENGTH_DAYS = MAX_BUDGET_DAYS - 2;

/** Whether the time of `budget` has passed, so its agent can no longer pay. */
export const isBudgetOver = (budget: AgentBudget): boolean => budget.expiresAt < nowSeconds();

const agentOf = ({ keys }: BudgetSlot): string => keys.agent.publicKey();

/** The budget contract and agent key after `slot`, or the company's first. */
export function nextSlot({ client, secrets }: ReadySession, slot: BudgetSlot | null): BudgetSlot {
  const number = slot === null ? 0 : slot.number + 1;
  return budgetSlot(client, secrets, feeWallet(secrets).publicKey(), number);
}

/** Throws while the budget in force can pay one of `accounts`. The budget keeps its own list, so whoever leaves the payroll or
changes their address would stay payable. */
export async function refuseBudgetPayees(
  { client, secrets }: ReadySession,
  accounts: (string | null)[],
): Promise<void> {
  if (accounts.every((account) => account === null)) return;
  const slot = await newestBudgetSlot(client, secrets, feeWallet(secrets).publicKey());
  const budget = slot && (await new BudgetClient(client, slot.keys).budget());
  if (!budget || isBudgetOver(budget)) return;
  const payee = budget.people.find(({ address }) => accounts.includes(address));
  if (payee)
    throw new Error(
      `Your agent's budget can still pay ${payee.name} at this private address. Change the budget without them or end it on the AI agents page first.`,
    );
}

/** What the employer typed into the budget form, checked; `lastDay` is in the reader's time zone, as "YYYY-MM-DD". */
type BudgetOrder = {
  amount: bigint;
  /** The most one person can get in a month; `null` for no limit. */
  personLimit: bigint | null;
  people: string[];
  lastDay: string;
  /** What was left of the budget in force when the form was filled in; 0 without one. */
  replaces: bigint;
};

/** Sets the budget of `slot`, in place of the one in force. `order.people` are ids in the directory. */
export async function setAgentBudget(
  { session, company }: App,
  slot: BudgetSlot,
  order: BudgetOrder,
  progress: Progress,
): Promise<void> {
  const { client, actor, secrets, engine } = session;
  progress("Checking the XLM for fees");
  /** Creating the contract, funding the agent and setting the budget. */
  await company.prepareFees(3, { extra: await agentFunding(client, agentOf(slot)) });
  const people = order.people.map((id): BudgetPerson => {
    const { name, role, salary, account } = company.person(id);
    if (!account) throw new Error(`Add the private address of ${name} on the Employees page.`);
    return { address: account, name, role, usual: salary };
  });
  const expiresAt = Math.floor(Date.parse(`${order.lastDay}T23:59:59`) / 1000);
  const provers = { register: await prover("register"), setSpender: await prover("set_spender") };
  const { amount, personLimit, replaces } = order;
  await setBudget(
    client,
    actor,
    secrets,
    engine,
    slot,
    { amount, personLimit, people, expiresAt, replaces },
    provers,
    progress,
  );
}

/** Ends the budget, and returns what is left of it and of the agent's XLM. */
export async function endAgentBudget(
  { session, company }: App,
  { keys }: BudgetSlot,
  progress: Progress,
): Promise<void> {
  const { client, actor, secrets } = session;
  progress("Checking the XLM for fees");
  await company.prepareFees(1);
  progress("Ending the budget");
  await endBudget(client, actor, secrets, keys);
}

/** Returns the XLM that is left in the agent's wallet after its budget ended. That wallet pays the network fee. */
export async function returnAgentFees(
  { session: { client, actor } }: App,
  { keys }: BudgetSlot,
  progress: Progress,
): Promise<void> {
  progress("Returning the XLM");
  await returnAgentXlm(client, actor, keys);
}

/** Fills up the XLM that pays the agent's network fees. */
export async function refillAgent(
  { session, company }: App,
  slot: BudgetSlot,
  progress: Progress,
): Promise<void> {
  const { client, actor } = session;
  progress("Checking the XLM for fees");
  await company.prepareFees(1, { extra: await agentFunding(client, agentOf(slot)) });
  progress("Adding XLM");
  await fundAgent(client, actor.signer, agentOf(slot));
}
