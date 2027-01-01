import {
  CLIENT_INFO_META_KEY,
  McpServer,
  type CallToolResult,
  type ServerContext,
} from "@modelcontextprotocol/server";
import {
  AGENT_INSTRUCTIONS,
  AGENT_TOOLS,
  BUDGET_INSTRUCTIONS,
  BUDGET_TOOLS,
  visibleText,
  type AgentName,
} from "@sealary/sdk/agents";
import { z } from "zod";

import manifest from "../package.json" with { type: "json" };
import type { AgentCalls, Settled } from "./calls";

/** How long one request waits for an action. Codex gives up on a tool after 60 seconds unless told otherwise, and an
approval or a proof can take longer, so the agent then asks again with wait_for_action. */
export const WAIT_MS = 45_000;

export const VERSION = manifest.version;

/** Everything an agent reads passes here, so no text in it can hold words that a person would not see. */
const textResult = (value: unknown, isError = false): CallToolResult => ({
  content: [
    {
      type: "text",
      text: JSON.stringify(value, (_key, item: unknown) =>
        typeof item === "string" ? visibleText(item) : item,
      ),
    },
  ],
  isError,
});

function toResult({ id, step, outcome }: Settled): CallToolResult {
  if (!outcome)
    return textResult({
      status: "in_progress",
      step,
      action_id: id,
      next: "Call wait_for_action with this action_id.",
    });
  return "error" in outcome
    ? textResult({ error: outcome.error }, true)
    : textResult(outcome.result);
}

/** What the approval in Sealary calls the agent, from the names its client sends. */
function clientName(names: string): AgentName {
  if (/claude/i.test(names)) return "Claude";
  if (/codex|openai|chatgpt/i.test(names)) return "Codex";
  return "An AI agent";
}

const SERVERS = {
  /** Everything the open Sealary tab does. */
  account: {
    name: "sealary",
    title: "Sealary",
    instructions: AGENT_INSTRUCTIONS,
    tools: AGENT_TOOLS,
  },
  /** Payments from the agent's own budget. */
  budget: {
    name: "sealary-budget",
    title: "Sealary budget",
    instructions: BUDGET_INSTRUCTIONS,
    tools: BUDGET_TOOLS,
  },
};

/** The MCP server of one agent. `userAgent` is the name it sent over HTTP, if it connected that way. */
export function sealaryServer(
  kind: keyof typeof SERVERS,
  calls: AgentCalls,
  userAgent: string | null,
): McpServer {
  const { name: serverName, title: serverTitle, instructions, tools } = SERVERS[kind];
  const server = new McpServer(
    { name: serverName, title: serverTitle, version: VERSION },
    { instructions },
  );
  /** MCP clients from 2026 on send their name with every request, earlier ones only when they connect. */
  const client = (ctx: ServerContext) => {
    const envelope = ctx.mcpReq.envelope as
      Record<string, { name?: string } | undefined> | undefined;
    return clientName(
      `${envelope?.[CLIENT_INFO_META_KEY]?.name ?? server.server.getClientVersion()?.name} ${userAgent}`,
    );
  };
  for (const [name, { title, description, canChange, readsOutsideText, input }] of Object.entries(
    tools,
  )) {
    const annotations = {
      readOnlyHint: !canChange,
      destructiveHint: canChange,
      idempotentHint: !canChange,
      openWorldHint: canChange || readsOutsideText,
    };
    server.registerTool(
      name,
      { title, description, inputSchema: input, annotations },
      async (args: unknown, ctx: ServerContext) => {
        const id = await calls.start({ tool: name, args, client: client(ctx) });
        return toResult(await calls.settle(id, WAIT_MS));
      },
    );
  }
  server.registerTool(
    "wait_for_action",
    {
      title: "Wait for an action",
      description:
        'Waits for an action that answered "in_progress", such as a payment or one that needs an approval in Sealary, and returns its result.',
      inputSchema: z.object({ action_id: z.uuid() }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ action_id }) => toResult(await calls.settle(action_id, WAIT_MS)),
  );
  return server;
}
