import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import type { AgentChannel } from "@sealary/sdk/agents";

import { CallRefused, PROBLEMS, type AgentCalls, type Problem, type Settled } from "./calls";

const START_TIMEOUT_MS = 15_000;
/** Added to the wait the service was asked for. */
const ANSWER_TIMEOUT_MS = 15_000;
const RETRY_MS = 3_000;

const refusal = z.object({
  problem: z.custom<Problem>(
    (value) => typeof value === "string" && Object.hasOwn(PROBLEMS, value),
  ),
});
const startedCall = z.object({ id: z.string() });
/** `step`, and `result` once the call has ended, are sealed by the tab. The service itself ends a call without a result. */
const callState = z.object({
  step: z.string(),
  outcome: z.object({ result: z.string().optional() }).nullable(),
});

/** Reaches the tab through the MCP service at `service`, with every message sealed for `channel`. The service is not
trusted: its own words never reach the agent, and what it passes on counts only when the tab sealed it. */
export function sealedCalls(service: string, channel: AgentChannel): AgentCalls {
  /** The service's id of each call, by the id that is sealed inside it. */
  const serviceIds = new Map<string, string>();

  async function request<T>(
    path: string,
    timeoutMs: number,
    schema: z.ZodType<T>,
    body?: unknown,
  ): Promise<T> {
    const res = await fetch(`${service}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${channel.token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const answer: unknown = await res.json();
    const refused = refusal.safeParse(answer).data;
    if (refused) throw new CallRefused(refused.problem);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return schema.parse(answer);
  }

  return {
    async start(call) {
      const id = randomUUID();
      const sealed = await channel.sealCall({ id, ...call });
      try {
        const started = await request("/calls", START_TIMEOUT_MS, startedCall, { sealed });
        serviceIds.set(id, started.id);
      } catch (e) {
        /** The tab did not seal a refusal either, so the server may have made it up. */
        const problem = e instanceof CallRefused ? e.message : "Sealary's server did not answer.";
        throw new Error(
          `${problem} The request may still have reached Sealary, so call get_status before you try again.`,
          { cause: e },
        );
      }
      return id;
    },

    async settle(id, waitMs): Promise<Settled> {
      const serviceId = serviceIds.get(id);
      if (!serviceId) throw new CallRefused("unknownAction");
      const running = (step: string): Settled => ({ id, step, outcome: null });
      let state: z.infer<typeof callState>;
      try {
        state = await request(
          `/calls/${encodeURIComponent(serviceId)}`,
          waitMs + ANSWER_TIMEOUT_MS,
          callState,
        );
      } catch (e) {
        if (e instanceof CallRefused) throw e;
        await pause(RETRY_MS);
        return running("Sealary's server does not answer at the moment");
      }
      const { step, outcome } = state;
      const sealed = outcome ? outcome.result : step;
      const update =
        sealed === undefined ? null : await channel.openUpdate(id, sealed).catch(() => null);
      if (!update)
        return outcome
          ? { id, step: "", outcome: { error: PROBLEMS.closed } }
          : running("Starting");
      if ("step" in update) return running(update.step);
      return {
        id,
        step: "",
        outcome: "error" in update ? { error: update.error } : { result: update.result },
      };
    },
  };
}
