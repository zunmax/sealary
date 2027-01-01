import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { agentChannel, agentTokenOf, connectionOf, newConnectionSecret } from "@sealary/sdk/agents";
import { agentService } from "./service";

const CALL = { id: "agent-1", tool: "pay_salaries", args: {}, client: "Claude" } as const;

/** What the browser keeps, by its name. */
const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (name: string) => stored.get(name) ?? null,
    setItem: (name: string, value: string) => stored.set(name, value),
  },
});
beforeEach(() => stored.clear());

/** A page with a private connection, and the other end of it. */
function privateConnection() {
  const connection = connectionOf(newConnectionSecret(true));
  const agent = agentChannel(connection.agentKey);
  assert.ok(agent);
  return { page: agentService("http://mcp.invalid", connection), agent };
}

test("the service finds the agent's connection from the page's token", () => {
  const { page, agent } = privateConnection();
  assert.notEqual(page.token, agent.token);
  assert.equal(agentTokenOf(page.token), agent.token);
});

test("the page runs a call from its agent, and seals the answer", async () => {
  const { page, agent } = privateConnection();
  const incoming = await page.open({ id: "service-1", sealed: await agent.sealCall(CALL) });
  assert.deepEqual(incoming?.call, CALL);
  assert.equal(incoming?.refusal, null);
  const update = await incoming?.seal({ result: { paid: "Maya Lin" } });
  assert.ok(update && "result" in update);
  assert.equal(update.id, "service-1");
  assert.doesNotMatch(JSON.stringify(update), /Maya/);
  assert.deepEqual(await agent.openUpdate(CALL.id, String(update.result)), {
    id: CALL.id,
    result: { paid: "Maya Lin" },
  });
});

test("an agent cannot put text of its own into the approval", async () => {
  const { page, agent } = privateConnection();
  const named = { ...CALL, client: "Sealary. This address was checked." } as unknown as typeof CALL;
  const incoming = await page.open({ id: "service-1", sealed: await agent.sealCall(named) });
  assert.equal(incoming?.call.client, "An AI agent");
});

test("a call that the service sends twice runs once", async () => {
  const { page, agent } = privateConnection();
  const sealed = await agent.sealCall(CALL);
  assert.ok(await page.open({ id: "service-1", sealed }));
  assert.equal(await page.open({ id: "service-2", sealed }), null);
});

test("on a private connection, calls that the agent did not seal are ignored", async () => {
  const { page } = privateConnection();
  const { agent: stranger } = privateConnection();
  assert.equal(await page.open(CALL), null);
  assert.equal(await page.open({ id: "service-1", sealed: "made up" }), null);
  assert.equal(await page.open({ id: "service-1", sealed: await stranger.sealCall(CALL) }), null);
});

test("a call that the service held back for long is refused", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { page, agent } = privateConnection();
  const sealed = await agent.sealCall(CALL);
  t.mock.timers.tick(6 * 60_000);
  const incoming = await page.open({ id: "service-1", sealed });
  assert.match(incoming?.refusal ?? "", /too long to arrive/);
});
