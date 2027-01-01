import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agentChannel,
  agentTokenOf,
  connectionOf,
  isPrivateAgentKey,
  newConnectionSecret,
  type AgentChannel,
} from "./agent-channel";

const CALL = {
  id: "call-1",
  tool: "pay_salaries",
  args: { employees: ["Ann"] },
  client: "Claude",
} as const;

const newAgentKey = (isPrivate: boolean): string =>
  connectionOf(newConnectionSecret(isPrivate)).agentKey;

function channelOf(key: string): AgentChannel {
  const channel = agentChannel(key);
  assert.ok(channel);
  return channel;
}

test("only a private key opens an encrypted channel", () => {
  const plain = newAgentKey(false);
  assert.match(plain, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(isPrivateAgentKey(plain), false);
  for (const key of [plain, "", "private_", "private_abc", `${newAgentKey(true)}A`])
    assert.equal(agentChannel(key), null);
});

test("an agent key names the connection, and does not hold what the tab shows the service", () => {
  for (const isPrivate of [true, false]) {
    const secret = newConnectionSecret(isPrivate);
    const { agentKey, pageToken } = connectionOf(secret);
    assert.deepEqual(connectionOf(secret), { agentKey, pageToken });
    assert.equal(isPrivateAgentKey(agentKey), isPrivate);
    assert.match(pageToken, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(isPrivate ? channelOf(agentKey).token : agentKey, agentTokenOf(pageToken));
    const hex = (text: string) =>
      Buffer.from(text.replace("private_", ""), "base64url").toString("hex");
    assert.ok(!hex(agentKey).includes(hex(pageToken)));
    assert.ok(!hex(agentKey).includes(hex(secret)));
  }
});

test("a damaged secret makes no connection", () => {
  for (const wrong of ["", "private_", "abc", `${newConnectionSecret(false)}AAAA`])
    assert.throws(() => connectionOf(wrong), /damaged/);
});

test("a call opens at the other end, and nothing in it can be read on the way", async () => {
  const key = newAgentKey(true);
  const sealed = await channelOf(key).sealCall(CALL);
  assert.doesNotMatch(Buffer.from(sealed, "base64url").toString("latin1"), /pay_salaries|Ann/);
  assert.deepEqual(await channelOf(key).openCall(sealed), { call: CALL, isFresh: true });
});

test("a call made with another key or changed on the way does not open", async () => {
  const channel = channelOf(newAgentKey(true));
  const sealed = await channel.sealCall(CALL);
  const bytes = Buffer.from(sealed, "base64url");
  bytes[20] = (bytes[20] ?? 0) ^ 1;
  await assert.rejects(channelOf(newAgentKey(true)).openCall(sealed));
  await assert.rejects(channel.openCall(bytes.toString("base64url")));
  await assert.rejects(channel.openCall("not sealed"));
});

test("a call older than five minutes is not fresh", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const channel = channelOf(newAgentKey(true));
  const sealed = await channel.sealCall(CALL);
  t.mock.timers.tick(5 * 60_000);
  assert.equal((await channel.openCall(sealed)).isFresh, true);
  t.mock.timers.tick(1);
  assert.equal((await channel.openCall(sealed)).isFresh, false);
});

test("an answer counts only for the call it was made for", async () => {
  const channel = channelOf(newAgentKey(true));
  const update = { id: CALL.id, result: { done: true } };
  const sealed = await channel.sealUpdate(update);
  assert.deepEqual(await channel.openUpdate(CALL.id, sealed), update);
  await assert.rejects(channel.openUpdate("call-2", sealed));
  await assert.rejects(channel.openUpdate(CALL.id, await channel.sealCall(CALL)));
});
