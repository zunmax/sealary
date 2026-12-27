#!/usr/bin/env node
/** Connects Claude Code or Codex to Sealary in one of two ways. With SEALARY_BUDGET it pays from the agent's own budget by
itself. With SEALARY_URL and SEALARY_KEY it passes encrypted messages to the owner's open Sealary tab, through a server
that cannot read them. The agent starts and stops it. */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { agentChannel } from "@sealary/sdk/agents";

import type { AgentCalls } from "./calls";
import { sealedCalls } from "./sealed-calls";
import { VERSION, sealaryServer } from "./tools";

/** Standard output carries the messages to the agent, so problems go to standard error. */
function fail(problem: string): never {
  console.error(`@sealary/agent: ${problem}`);
  process.exit(1);
}

/** A setting is missing or wrong. The value could be a key, so it is never shown. */
function settingWrong(problem: string): never {
  fail(`${problem} Copy the settings from Sealary's AI agents page again.`);
}

const USAGE = `@sealary/agent ${VERSION}
Connects Claude Code or Codex to Sealary, private payroll on Stellar testnet.

Your agent starts this program itself, as an MCP server. Copy its settings from
Sealary's AI agents page into your agent. They are environment variables:

  SEALARY_BUDGET               Pays people from the agent's own budget.
  SEALARY_URL and SEALARY_KEY  Uses your open Sealary tab, end-to-end encrypted.

Options:
  --help, -h  Shows this text.
  --version   Shows the version.`;

function tabCalls(): AgentCalls {
  const service = URL.parse(process.env.SEALARY_URL ?? "");
  if (!service) settingWrong("SEALARY_URL is not an address.");
  if (
    service.protocol !== "https:" &&
    service.hostname !== "localhost" &&
    service.hostname !== "127.0.0.1"
  )
    settingWrong("SEALARY_URL has to start with https.");
  const channel = agentChannel(process.env.SEALARY_KEY ?? "");
  if (!channel) settingWrong("SEALARY_KEY is not a private connection key.");
  return sealedCalls(service.href.replace(/\/+$/, ""), channel);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(USAGE);
  process.exit(0);
}
if (args.includes("--version")) {
  console.log(`@sealary/agent ${VERSION}`);
  process.exit(0);
}
/** An argument could be a key that was put in the wrong place, so it is not repeated. */
if (args.length > 0)
  fail("The only options are --help and --version. Settings are environment variables.");
if (!process.env.SEALARY_BUDGET && !process.env.SEALARY_URL && !process.env.SEALARY_KEY)
  settingWrong("SEALARY_BUDGET, or SEALARY_URL and SEALARY_KEY, have to be set.");

/** The agent closes the input when it stops. The proving library's threads would keep this program running after that. */
process.stdin.once("end", () => process.exit(0));

const agentKey = process.env.SEALARY_BUDGET;
if (agentKey) {
  /** Loaded only here, because it brings the Stellar SDK and the proving library. */
  const { budgetCalls } = await import("./budget-calls");
  const calls = budgetCalls(agentKey) ?? settingWrong("SEALARY_BUDGET is not an agent key.");
  serveStdio(() => sealaryServer("budget", calls, null));
} else {
  const calls = tabCalls();
  serveStdio(() => sealaryServer("account", calls, null));
}
