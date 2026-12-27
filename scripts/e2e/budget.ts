/** Lets an AI agent pay from a budget on Stellar testnet: the owner sets one, the `@sealary/agent` program pays from it with
real proofs and refuses what the owner did not allow, and the owner ends it. Fresh wallets play every role. */
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import {
  AccountEngine,
  SealaryClient,
  TESTNET,
  actorFor,
  budgetSlot,
  buyUsdc,
  deposit,
  endBudget,
  friendbot,
  merge,
  setBudget,
  setUpAccount,
  unlockAccount,
  walletBalances,
  type AccountSecrets,
} from "@sealary/sdk";
import { registerCircuit, setSpenderCircuit } from "@sealary/sdk/circuits";
import { CircuitProver, MemoryStore } from "stellar-confidential-token-sdk";
import { check, finish, messageSigner, signerOf, step, stopped } from "./checks";

const USDC = 10_000_000n;
const AGENT_PROGRAM = fileURLToPath(
  new URL("main.ts", import.meta.resolve("@sealary/agent/tools")),
);

const client = new SealaryClient();
const provers = {
  register: new CircuitProver(registerCircuit, { zk: true }),
  setSpender: new CircuitProver(setSpenderCircuit, { zk: true }),
};
const engineOf = (secrets: AccountSecrets) =>
  new AccountEngine({ client }, secrets, new MemoryStore());

/** What `secrets`'s private account holds, with what it has not merged yet. */
async function balanceOf(secrets: AccountSecrets): Promise<bigint> {
  const { spendable, receiving } = await engineOf(secrets).sync();
  return spendable.v + receiving.v;
}

/** Starts the program as Claude Code does, with `agentKey` as its only setting. */
async function startAgent(agentKey: string) {
  const agent = new Client({ name: "claude-code", version: "1.0.0" });
  await agent.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", import.meta.resolve("tsx"), AGENT_PROGRAM],
      env: { SEALARY_BUDGET: agentKey },
    }),
  );
  return agent;
}

/** Calls a tool and waits until it is done. `text` is the answer as the agent reads it. */
async function use(agent: Client, tool: string, args: Record<string, unknown> = {}) {
  for (let name = tool, input = args; ;) {
    const { content, isError } = await agent.callTool({ name, arguments: input });
    const text = (content as { text?: string }[])[0]?.text ?? "";
    const running = /"status":"in_progress".*"action_id":"([0-9a-f-]+)"/.exec(text);
    if (!running) return { isError: isError === true, text };
    name = "wait_for_action";
    input = { action_id: running[1] };
  }
}

try {
  const wallets = [Keypair.random(), Keypair.random(), Keypair.random()] as const;
  const [owner] = wallets;
  const unlock = (wallet: Keypair) =>
    unlockAccount(client, messageSigner(wallet), wallet.publicKey());
  const [company, ann, omar] = await step("three wallets have a private account", async () => {
    await Promise.all(wallets.map((wallet) => friendbot(TESTNET, wallet.publicKey())));
    const secrets = await Promise.all([unlock(wallets[0]), unlock(wallets[1]), unlock(wallets[2])]);
    for (const [i, wallet] of wallets.entries()) {
      const own = secrets[i];
      if (own) await setUpAccount(client, signerOf(wallet), own, provers.register);
    }
    return secrets;
  });
  const actor = await actorFor(client, signerOf(owner), company);
  const slot = budgetSlot(client, company, owner.publicKey(), 0);
  const person = ({ address }: AccountSecrets, name: string) => ({
    address,
    name,
    role: "Designer",
    usual: 2n * USDC,
  });
  await step("the owner sets a budget of 6 USDC, at most 3 for one person", async () => {
    await buyUsdc(client, signerOf(owner), 20n * USDC, 100n * USDC);
    await deposit(client, signerOf(owner), company.address, 20n * USDC);
    await merge(client, actor);
    const budget = {
      amount: 6n * USDC,
      personLimit: 3n * USDC,
      people: [person(ann, "Ann"), person(omar, "Omar")],
      expiresAt: Math.floor(Date.now() / 1000) + 86_400,
      replaces: 0n,
    };
    await setBudget(client, actor, company, engineOf(company), slot, budget, provers);
  });

  const agent = await step("the agent program starts", () => startAgent(slot.agentKey));
  const pay = (...payments: [to: string, amount: string, reference: string][]) =>
    use(agent, "pay_from_budget", {
      payments: payments.map(([to, amount, reference]) => ({ to, amount, reference })),
    });
  const refuses = async (name: string, expected: RegExp, ...payment: [string, string, string]) => {
    const { isError, text } = await pay(payment);
    check(`it refuses ${name}`, isError && expected.test(text), text);
  };

  const names = (await agent.listTools()).tools.map((tool) => tool.name).sort();
  check(
    "it has the tools of a budget and no others",
    names.join() === "get_budget,list_budget_payments,pay_from_budget,wait_for_action",
    names.join(),
  );
  const read = await use(agent, "get_budget");
  check(
    "it reads what is left and whom it can pay",
    /"left":"6 USDC".*Ann.*Omar/.test(read.text),
    read.text,
  );

  const paid = await pay(["Ann", "1.5", "Invoice 2041"], ["Omar", "2", "Invoice 7"]);
  check(
    "it pays two people without asking",
    /"left_in_budget":"2\.50 USDC"/.test(paid.text),
    paid.text,
  );
  check("Ann got 1.5 USDC", (await balanceOf(ann)) === (3n * USDC) / 2n);
  check("Omar got 2 USDC", (await balanceOf(omar)) === 2n * USDC);

  await refuses("a paid invoice, spelled anew", /already paid/, "Ann", "1.5", "INVOICE  2041");
  await refuses("more than one person may get", /owner allows 3 /, "Ann", "2", "Invoice 2050");
  await refuses("more than is left", /more than what is left/, "Omar", "2.6", "Invoice 8");
  await refuses("someone not on the list", /not one of the people/, "Mallory", "1", "Invoice 9");
  await refuses("a negative amount", /not an amount/, "Ann", "-3", "Invoice 10");
  const listed = await use(agent, "list_budget_payments");
  check(
    "only the two payments are in the list",
    (listed.text.match(/"reference"/g) ?? []).length === 2,
    listed.text,
  );

  await step("the owner ends the budget", () => endBudget(client, actor, company, slot.keys));
  await refuses("any payment after that", /no budget/, "Omar", "1", "Invoice 11");
  check(
    "the agent's XLM went back to the owner",
    !(await walletBalances(client, slot.keys.agent.publicKey())).isFunded,
  );
  await agent.close();
} catch (e) {
  stopped(e);
} finally {
  await Promise.all(Object.values(provers).map((prover) => prover.destroy()));
}
finish("e2e:budget");
