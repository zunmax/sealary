import {
  agentMessage,
  backoff,
  type AgentCall,
  type AgentReport,
  type AgentUpdate,
  type SealedCall,
} from "@sealary/sdk";
import type { AgentService } from "./service";

/** `elsewhere`: another tab of this browser answers the agents. `unreachable`: the MCP service does not answer. */
export type LinkState = "connecting" | "ready" | "elsewhere" | "unreachable";

const FIRST_RETRY_MS = 3_000;
/** Short enough that agents are answered soon after the owner starts the service. */
const LONGEST_RETRY_MS = 15_000;
/** The service sends an empty line every 15 seconds, so a longer silence means the connection is lost. */
const SILENCE_MS = 45_000;
/** The service takes calls of up to 1 MiB, so a line this long never ends. */
const MAX_LINE_LENGTH = 2 * 1024 * 1024;
const REPORT_TIMEOUT_MS = 10_000;
const REPORT_ATTEMPTS = 3;

type Listener = {
  /** `report` tells the agent how the call is going. `connection` aborts when the service can no longer follow it. */
  onCall(
    call: AgentCall,
    report: (report: AgentReport) => Promise<void>,
    connection: AbortSignal,
  ): void;
  onState(state: LinkState): void;
};

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** The calls the service streams, one JSON object per line. Ends when the stream does, or goes silent. */
async function* callsIn(body: ReadableStream<Uint8Array>): AsyncGenerator<AgentCall | SealedCall> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const silence = setTimeout(() => void reader.cancel().catch(() => undefined), SILENCE_MS);
    const { done: isDone, value } = await reader.read().finally(() => clearTimeout(silence));
    if (isDone) return;
    const lines = (text + decoder.decode(value, { stream: true })).split("\n");
    text = lines.pop() ?? "";
    if (text.length > MAX_LINE_LENGTH) return void reader.cancel().catch(() => undefined);
    for (const line of lines) if (line) yield agentMessage.parse(JSON.parse(line));
  }
}

/** Answers agents until `signal` aborts, and connects again whenever the service went away. */
async function listen(
  service: AgentService,
  signal: AbortSignal,
  { onCall, onState }: Listener,
): Promise<void> {
  onState("connecting");
  let failures = 0;
  while (!signal.aborted) {
    const connection = new AbortController();
    try {
      const res = await fetch(`${service.url}/page`, { headers: bearer(service.token), signal });
      if (!res.ok || !res.body) throw new Error(`The MCP service answered HTTP ${res.status}.`);
      onState("ready");
      failures = 0;
      for await (const message of callsIn(res.body)) {
        const incoming = await service.open(message);
        if (!incoming) continue;
        const { call, refusal, seal } = incoming;
        const report = async (about: AgentReport) => send(service, await seal(about));
        if (refusal) void report({ error: refusal });
        else onCall(call, report, connection.signal);
      }
    } catch {
      /** A service that stopped, or is not running yet, is tried again below. */
    }
    connection.abort();
    if (signal.aborted) return;
    onState("unreachable");
    await pause(backoff(failures++, FIRST_RETRY_MS, LONGEST_RETRY_MS), signal);
  }
}

/** Answers agents from this tab once no other tab of the browser does, until `signal` aborts. */
export async function answerAgents(
  service: AgentService,
  signal: AbortSignal,
  listener: Listener,
): Promise<void> {
  const name = `sealary:agent:${service.token}`;
  const { held } = await navigator.locks.query();
  if (signal.aborted) return;
  if (held?.some((lock) => lock.name === name)) listener.onState("elsewhere");
  /** Waiting for the lock ends with an AbortError when the signal aborts. */
  await navigator.locks
    .request(name, { signal }, () => listen(service, signal, listener))
    .catch(() => undefined);
}

/** Tells the service how a call is going. The service ignores a repeat, so a lost report is sent again. */
async function send({ url, token }: AgentService, update: AgentUpdate): Promise<void> {
  for (let attempt = 0; attempt < REPORT_ATTEMPTS; attempt++) {
    const res = await fetch(`${url}/page`, {
      method: "POST",
      headers: { ...bearer(token), "content-type": "application/json" },
      body: JSON.stringify(update),
      signal: AbortSignal.timeout(REPORT_TIMEOUT_MS),
    }).catch(() => null);
    if (res?.ok) return;
    await pause(backoff(attempt, FIRST_RETRY_MS, LONGEST_RETRY_MS));
  }
}
