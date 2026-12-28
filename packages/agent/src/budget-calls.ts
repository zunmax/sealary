import { randomUUID } from "node:crypto";
import {
  BudgetClient,
  Refusal,
  SealaryClient,
  parseAgentKey,
  type BudgetPayment,
  type BudgetPerson,
} from "@sealary/sdk";
import { agentTime, parseUsdc, plainStroops, type BudgetToolInput } from "@sealary/sdk/agents";
import { spenderTransferCircuit } from "@sealary/sdk/circuits";
import { CircuitProver } from "@sealary/sdk/token";

import type { AgentCalls, Outcome } from "./calls";

type Progress = (step: string) => void;

const usdc = (stroops: bigint) => `${plainStroops(stroops)} USDC`;

/** The one person the agent means: by address, or by a name that only one of them has. */
function findPerson(people: BudgetPerson[], to: string): BudgetPerson {
  const wanted = to.trim().toLowerCase();
  const [person, another] = people.filter(
    ({ address, name }) => address.toLowerCase() === wanted || name.trim().toLowerCase() === wanted,
  );
  if (!person)
    throw new Refusal(
      `${to} is not one of the people this budget can pay. get_budget lists them, and only the owner can add someone.`,
    );
  if (another)
    throw new Refusal(`More than one person is called ${to}. Use the address from get_budget.`);
  return person;
}

const MAX_LOGGED_LENGTH = 300;

/** Why a call failed, for the agent. A server's own text could give it instructions, and nobody approves what the agent does
next, so that text goes only to standard error. */
function reasonFor(error: unknown): string {
  if (error instanceof Refusal) return error.message;
  console.error(`@sealary/agent: ${JSON.stringify(String(error)).slice(0, MAX_LOGGED_LENGTH)}`);
  return "Stellar did not answer as expected. Try again in a minute, and call get_budget first to see whether there is XLM left for the network fees.";
}

/** A payment the agent asked for, with the name of who it is for. */
type Order = { name: string; payment: BudgetPayment };

const describe = ({ name, payment }: Order) => ({
  to: name,
  amount: usdc(payment.amount),
  reference: payment.reference,
});

/** The tools of one budget. Every read asks Stellar again, since the owner can change or end the budget at any time. */
function budgetTools(budget: BudgetClient, prover: CircuitProver) {
  const inForce = async () => {
    const current = await budget.budget();
    if (!current)
      throw new Refusal(
        "There is no budget. The owner ended it or has not set one. They can set one on the AI agents page in Sealary.",
      );
    return current;
  };

  return {
    get_budget: async () => {
      const [{ amount, left, personLimit, expiresAt, people }, fees, paid] = await Promise.all([
        inForce(),
        budget.fees(),
        budget.paidThisMonth(),
      ]);
      return {
        left: usdc(left),
        set_to: usdc(amount),
        most_for_one_person_in_a_month: personLimit === null ? "no limit" : usdc(personLimit),
        until: agentTime(expiresAt),
        ...(expiresAt * 1000 < Date.now() && {
          note: "The time is over, so nothing can be paid until the owner sets a new budget.",
        }),
        xlm_for_network_fees: plainStroops(fees),
        people: people.map(({ address, name, role, usual }) => {
          const paidForPerson = paid.get(address);
          return {
            name,
            role,
            usual_pay: usdc(usual),
            paid_this_month: paidForPerson === null ? "unknown" : usdc(paidForPerson ?? 0n),
            address,
          };
        }),
      };
    },

    list_budget_payments: async ({ limit }: BudgetToolInput<"list_budget_payments">) => {
      const [current, receipts] = await Promise.all([budget.budget(), budget.receipts(limit)]);
      const names = new Map(current?.people.map(({ address, name }) => [address, name]));
      return {
        payments: [...receipts.values()].reverse().map(({ employee, note, paidAt }) => ({
          to: names.get(employee) ?? employee,
          amount: note ? usdc(note.amount) : "unknown",
          reference: note?.reference ?? "This receipt cannot be read.",
          date: agentTime(paidAt),
        })),
      };
    },

    pay_from_budget: async (
      { payments }: BudgetToolInput<"pay_from_budget">,
      progress: Progress,
    ) => {
      progress("Checking the budget");
      const { people } = await inForce();
      const orders = payments.map(({ to, amount, reference }): Order => {
        const person = findPerson(people, to);
        const stroops = parseUsdc(amount);
        if (stroops === null)
          throw new Refusal(
            `${amount} is not an amount. Use a number above zero with up to 7 decimals, such as 1500 or 1,500.25.`,
          );
        return {
          name: person.name,
          payment: { employee: person.address, amount: stroops, reference },
        };
      });
      const list = orders.map(({ payment }) => payment);
      /** Anything refused before the first transaction paid nobody, so it needs no account of who was paid. */
      let isSending = false;
      try {
        await budget.pay(list, prover, (from, to) => {
          isSending = true;
          progress(
            to - from === 1
              ? `Paying ${to} of ${list.length}`
              : `Paying ${from + 1} to ${to} of ${list.length}`,
          );
        });
      } catch (e) {
        const reason = reasonFor(e);
        if (!isSending) throw new Refusal(`${reason} Nobody was paid.`, { cause: e });
        const paid = await budget.arePaid(list).catch(() => null);
        if (!paid)
          throw new Refusal(
            `${reason} It is not known which of these payments went out. Call list_budget_payments before you try again.`,
            { cause: e },
          );
        const part = (isPaid: boolean) =>
          JSON.stringify(orders.filter((_, i) => paid[i] === isPaid).map(describe));
        throw new Refusal(
          `${reason} Paid: ${part(true)}. Not paid: ${part(false)}. Keep the same references when you try those again, so nobody is paid twice.`,
          { cause: e },
        );
      }
      const left = await budget.budget().then(
        (current) => current && usdc(current.left),
        () => null,
      );
      return { paid: orders.map(describe), ...(left && { left_in_budget: left }) };
    },
  };
}

type Call = { step: string; outcome: Outcome | null; ended: Promise<void> };

/** How long the result of a call can be read after it ended. */
const KEEP_MS = 60 * 60_000;

/** Runs the tools of the budget that `agentKey` opens in this program; `null` when it is not an agent key. */
export function budgetCalls(agentKey: string): AgentCalls | null {
  const client = new SealaryClient();
  const keys = parseAgentKey(client, agentKey);
  if (!keys) return null;
  const tools = budgetTools(
    new BudgetClient(client, keys),
    new CircuitProver(spenderTransferCircuit, { zk: true }),
  ) as Record<string, (args: never, progress: Progress) => Promise<unknown>>;
  const calls = new Map<string, Call>();
  /** Payments go one after another, because each is proven on what the one before it leaves. */
  let lastPayment: Promise<void> = Promise.resolve();

  return {
    async start({ tool, args }) {
      const runTool = tools[tool];
      if (!runTool) throw new Error(`A budget has no tool called ${tool}.`);
      const id = randomUUID();
      const call: Call = { step: "Starting", outcome: null, ended: Promise.resolve() };
      calls.set(id, call);
      const run = async () => {
        try {
          call.outcome = {
            result: await runTool(args as never, (step) => (call.step = step)),
          };
        } catch (e) {
          call.outcome = { error: reasonFor(e) };
        }
        setTimeout(() => calls.delete(id), KEEP_MS).unref();
      };
      call.ended = tool === "pay_from_budget" ? (lastPayment = lastPayment.then(run)) : run();
      return id;
    },

    async settle(id, waitMs) {
      const call = calls.get(id);
      if (!call)
        throw new Refusal(
          "There is no action with this id. Call list_budget_payments to see what was paid before you try again.",
        );
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        call.ended,
        new Promise((resolve) => (timer = setTimeout(resolve, waitMs))),
      ]);
      clearTimeout(timer);
      return { id, step: call.step, outcome: call.outcome };
    },
  };
}
