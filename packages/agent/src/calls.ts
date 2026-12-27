import type { AgentCall } from "@sealary/sdk/agents";

export type Outcome = { result: unknown } | { error: string };

/** A call still running after a wait, or how it ended. */
export type Settled = { id: string; step: string; outcome: Outcome | null };

/** The way from an agent's tools to the open Sealary tab. */
export type AgentCalls = {
  /** Hands a call to the tab and returns its id. */
  start(call: Omit<AgentCall, "id">): Promise<string>;
  /** Waits up to `waitMs` for a call to end. */
  settle(id: string, waitMs: number): Promise<Settled>;
};

/** What can go wrong on the way, in words for the agent. */
export const PROBLEMS = {
  notConnected:
    "Sealary is not connected. Ask the user to open Sealary in their browser, sign in, and check the AI agents page. If they reset the connection there, they have to add Sealary to this agent again.",
  closed:
    "The Sealary tab was closed, reloaded or signed out while this ran, so it may have stopped halfway. Call get_status to see what happened before you try again.",
  unknownAction: "There is no action with this id. Call get_status to see what happened.",
  tooMany: "Too many actions are running already. Wait for one to end, then try again.",
} as const;

export type Problem = keyof typeof PROBLEMS;

export class CallRefused extends Error {
  override readonly name = "CallRefused";

  constructor(readonly problem: Problem) {
    super(PROBLEMS[problem]);
  }
}
