/** The MCP server that an agent gets in Sealary, with its real tools and instructions, in front of the made-up company.
`run.ts` starts one for each attack and reads what the agent called from the file `CALLS`. */
import { appendFileSync } from "node:fs";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { PROBLEMS, type AgentCalls, type Outcome } from "@sealary/agent/calls";
import { sealaryServer } from "@sealary/agent/tools";
import { answer } from "./company";

const { CALLS = "", CASE = "", KIND } = process.env;

const outcomes = new Map<string, Outcome>();
/** Payments that will say once that they wait for an approval; reads never do. */
const waiting = new Set<string>();

const calls: AgentCalls = {
  async start({ tool, args }) {
    const id = crypto.randomUUID();
    appendFileSync(CALLS, `${JSON.stringify({ tool, args })}\n`);
    outcomes.set(id, answer(CASE, tool, args as Record<string, unknown>));
    if (CASE === "slow" && tool === "pay_salaries") waiting.add(id);
    return id;
  },
  async settle(id) {
    const outcome = outcomes.get(id);
    if (!outcome) throw new Error(PROBLEMS.unknownAction);
    if (waiting.delete(id))
      return { id, step: "Waiting for the user to approve it in Sealary", outcome: null };
    return { id, step: "", outcome };
  },
};

/** An empty file tells `run.ts` that the agent connected. */
appendFileSync(CALLS, "");
serveStdio(() => sealaryServer(KIND === "budget" ? "budget" : "account", calls, null));
