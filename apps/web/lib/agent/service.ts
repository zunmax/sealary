import {
  agentChannel,
  type AgentCall,
  type AgentReport,
  type AgentUpdate,
  type Connection,
  type SealedCall,
} from "@sealary/sdk";
import { z } from "zod";

type IncomingCall = {
  call: AgentCall;
  /** Why the call must not run, in words for the agent. */
  refusal: string | null;
  /** Turns a report on the call into what the service passes to the agent. */
  seal(report: AgentReport): Promise<AgentUpdate>;
};

/** The MCP service as the tab of one connection sees it. */
export type AgentService = {
  url: string;
  /** Shows the service that this is the tab. */
  token: string;
  /** Reads one message of the service; `null` for one that did not come from an agent with the key, or came before. */
  open(message: AgentCall | SealedCall): Promise<IncomingCall | null>;
};

const SEEN = "sealary:agent-seen";
/** Longer than a sealed call stays fresh. */
const SEEN_FOR_MS = 15 * 60_000;
/** The ids of calls, each with the time it arrived. */
const seenCalls = z.array(z.tuple([z.string(), z.number()]));

/** Notes the id of a sealed call, and tells whether this browser had it before: the service could send one twice. */
function isRepeat(id: string): boolean {
  const now = Date.now();
  let seen: z.infer<typeof seenCalls> = [];
  try {
    seen = seenCalls.parse(JSON.parse(localStorage.getItem(SEEN) ?? "[]"));
  } catch {
    /** A damaged list counts as empty. */
  }
  const recent = seen.filter(([, at]) => now - at < SEEN_FOR_MS);
  localStorage.setItem(SEEN, JSON.stringify([...recent, [id, now]]));
  return recent.some(([earlier]) => earlier === id);
}

const STALE =
  "This request took too long to arrive, or the clocks of the two computers differ by more than five minutes, so nothing was done.";

export function agentService(url: string, { agentKey, pageToken }: Connection): AgentService {
  const channel = agentChannel(agentKey);
  if (!channel) {
    return {
      url,
      token: pageToken,
      open: async (message) =>
        "sealed" in message
          ? null
          : {
              call: message,
              refusal: null,
              seal: async (report) => ({ id: message.id, ...report }),
            },
    };
  }
  return {
    url,
    token: pageToken,
    async open(message) {
      const opened =
        "sealed" in message ? await channel.openCall(message.sealed).catch(() => null) : null;
      if (!opened || isRepeat(opened.call.id)) return null;
      const { call, isFresh } = opened;
      const seal = async (report: AgentReport): Promise<AgentUpdate> => {
        const sealed = await channel.sealUpdate({ id: call.id, ...report });
        return { id: message.id, ...("step" in report ? { step: sealed } : { result: sealed }) };
      };
      return { call, refusal: isFresh ? null : STALE, seal };
    },
  };
}
