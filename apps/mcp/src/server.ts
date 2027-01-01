import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  hostHeaderValidation,
  localhostHostValidation,
  toNodeHandler,
} from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { agentTokenOf, agentUpdate } from "@sealary/sdk/agents";
import { CallRefused, type AgentCalls, type Problem } from "@sealary/agent/calls";
import { WAIT_MS, sealaryServer } from "@sealary/agent/tools";
import {
  REQUEST_TIMEOUT_MS,
  parseJson,
  readBody,
  sendJson,
  sendNothing,
  sendProblem,
} from "service-kit/http";
import { InProgress } from "service-kit/in-progress";
import { RequestLimit, TOO_MANY_REQUESTS } from "service-kit/request-limit";
import { openerOf } from "service-kit/tally";
import { z } from "zod";

import { CallStreams } from "./call-streams";
import type { Hosting } from "./config";
import { Relay } from "./relay";

/** A result lists at most 500 transactions, and a payment proof is about 20 KB. */
const MAX_BODY_BYTES = 1024 * 1024;
/** The largest thing that an agent sends is a payment proof, which its tool limits to 200,000 characters. */
const MAX_TOOL_CALL_BYTES = 512 * 1024;
/** How many requests may be on their way at once, each with up to `MAX_BODY_BYTES`. */
const MAX_ARRIVING = { visitor: 20, site: 40, everyone: 200 };
/** How many bytes of tool calls may wait at once. As objects in memory they can take over twenty times as much. */
const MAX_WAITING_BYTES = {
  visitor: 2 * 1024 * 1024,
  site: 4 * 1024 * 1024,
  everyone: 16 * 1024 * 1024,
};
/** How many answers with an outcome of up to `MAX_BODY_BYTES` may be open at once. */
const MAX_UNREAD = { visitor: 100, site: 200, everyone: 400 };

/** Proxies close a response that stays silent, often after 60 seconds, and a tab gives up on one after 45. */
const HEARTBEAT_MS = 15_000;

const REFUSED_STATUS: Record<Problem, number> = {
  notConnected: 409,
  closed: 410,
  unknownAction: 404,
  tooMany: 429,
};

/** 32 bytes in base64url, made by the Sealary tab. */
const KEY = /^Bearer ([A-Za-z0-9_-]{43})$/;

const keyOf = (req: IncomingMessage): string | null =>
  KEY.exec(req.headers.authorization ?? "")?.[1] ?? null;

/** Whether a request comes from a page of `site` or, without one, from a page on this computer. Programs send no origin. */
function isAllowedOrigin(origin: string | undefined, site: URL | null): boolean {
  if (origin === undefined) return true;
  if (site) return origin === site.origin;
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

const sealedCallBody = z.object({ sealed: z.string() });

/** The body as `schema` describes it; `undefined` when it is something else or too large. */
const readAs = async <T>(schema: z.ZodType<T>, req: IncomingMessage): Promise<T | undefined> =>
  schema.safeParse(parseJson((await readBody(req, MAX_BODY_BYTES)) ?? "")).data;

/** Keeps the response open and writes each call for the tab on a line of its own, as JSON. An empty line is a heartbeat. */
function streamCalls(
  relay: Relay,
  streams: CallStreams,
  key: string,
  req: IncomingMessage,
  res: ServerResponse,
): void {
  /** Behind the answer to an earlier request on the same connection, nothing would tell when the tab leaves. */
  if (!res.socket) {
    sendProblem(res, 400, "Open a connection of its own for each Sealary tab.");
    return;
  }
  const opener = openerOf(req);
  const disconnect = relay.connect(key, {
    opener,
    send: (call) => streams.write(res, opener, `${JSON.stringify(call)}\n`),
    /** Ending it instead would keep it open for as long as the tab leaves something unread. */
    close: () => res.destroy(),
  });
  if (!disconnect) {
    sendProblem(res, 503, "Too many Sealary tabs are connected. Try again later.");
    return;
  }
  streams.add(res, opener);
  res.writeHead(200, {
    "content-type": "application/x-ndjson",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-accel-buffering": "no",
  });
  res.flushHeaders();
  const heartbeat = setInterval(() => res.write("\n"), HEARTBEAT_MS);
  /** Without a listener, a write to a tab that just left would stop the whole service. */
  res.on("error", () => res.destroy());
  res.on("close", () => {
    clearInterval(heartbeat);
    disconnect();
  });
}

/** Takes a sealed call from `@sealary/agent`, or waits for one it sent earlier. */
async function passSealedCall(
  relay: Relay,
  unread: InProgress,
  key: string,
  id: string | undefined,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    if (id !== undefined) {
      const settled = await relay.settle(key, id, WAIT_MS);
      if (unread.add(req, res)) sendJson(res, 200, settled);
      else sendProblem(res, 429, TOO_MANY_REQUESTS, { retryAfter: 1 });
      return;
    }
    if (!relay.hasPage(key)) throw new CallRefused("notConnected");
    const call = await readAs(sealedCallBody, req);
    if (call) sendJson(res, 201, { id: relay.start(key, call) });
    else sendProblem(res, 400, "Send a sealed call.");
  } catch (e) {
    if (!(e instanceof CallRefused)) throw e;
    sendProblem(res, REFUSED_STATUS[e.problem], e.message, { problem: e.problem });
  }
}

/** Claude and Codex connect at `/mcp` and `@sealary/agent` at `/calls`, with a bearer token that names the connection. The
open Sealary tab connects at `/page` with a token of its own, from which that one follows. The service answers only under
its own name in `hosting` or, without that, the names of this computer. */
export function mcpServer(hosting: Hosting | null): Server {
  const relay = new Relay();
  const streams = new CallStreams();
  const requests = new RequestLimit(600, 60);
  const arriving = new InProgress(MAX_ARRIVING);
  const waiting = new InProgress(MAX_WAITING_BYTES);
  const unread = new InProgress(MAX_UNREAD);
  const isExpectedHost = hosting
    ? hostHeaderValidation([hosting.service.hostname])
    : localhostHostValidation();
  const handleMcp = toNodeHandler(
    createMcpHandler(({ authInfo, requestInfo }) => {
      if (!authInfo) throw new Error("A request reached the tools without its connection key.");
      const key = authInfo.token;
      const calls: AgentCalls = {
        start: async (call) => relay.start(key, call),
        settle: (id, waitMs) => relay.settle(key, id, waitMs),
      };
      return sealaryServer("account", calls, requestInfo?.headers.get("user-agent") ?? null);
    }),
    { maxRequestBodySize: MAX_TOOL_CALL_BYTES },
  );

  /** Answers an agent at `/mcp`. A tool call stays in memory for as long as it waits, even when its sender has left. */
  async function answerAgent(req: IncomingMessage, res: ServerResponse, key: string) {
    let call: unknown;
    if (req.method === "POST") {
      const body = await readBody(req, MAX_TOOL_CALL_BYTES);
      if (body === null) return sendProblem(res, 413, "The request is too long.");
      const giveBack = waiting.hold(req, Buffer.byteLength(body));
      if (!giveBack) return sendProblem(res, 429, TOO_MANY_REQUESTS, { retryAfter: 45 });
      setTimeout(giveBack, WAIT_MS).unref();
      call = parseJson(body);
    }
    if (!unread.add(req, res)) return sendProblem(res, 429, TOO_MANY_REQUESTS, { retryAfter: 1 });
    const auth = { token: key, clientId: "agent", scopes: [] };
    return handleMcp(Object.assign(req, { auth }), res, call);
  }

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<unknown> {
    /** A site that points its own name at this computer would otherwise count as local. */
    if (!isExpectedHost(req, res)) return;
    const { origin } = req.headers;
    if (!isAllowedOrigin(origin, hosting?.site ?? null))
      return sendProblem(res, 403, "Only Sealary's own pages may connect.");
    /** The path is exactly what the client sent, so it may not be a valid URL, such as "//". */
    const pathname = URL.parse(req.url ?? "/", "http://localhost")?.pathname ?? "";
    const call = /^\/calls(?:\/([0-9a-f-]{36}))?$/.exec(pathname);
    if (pathname === "/page" && origin) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-headers", "authorization, content-type");
      res.setHeader("vary", "origin");
      if (req.method === "OPTIONS") return sendNothing(res);
    }
    const retryAfter = requests.secondsToWait(req);
    if (retryAfter > 0) return sendProblem(res, 429, TOO_MANY_REQUESTS, { retryAfter });
    if (pathname !== "/mcp" && pathname !== "/page" && !call)
      return sendProblem(res, 404, "There is nothing at this path.");
    const shown = keyOf(req);
    if (!shown)
      return sendProblem(
        res,
        401,
        "Send the connection key from Sealary's AI agents page as a bearer token.",
      );
    if (req.method === "POST" && !arriving.add(req, req))
      return sendProblem(res, 429, TOO_MANY_REQUESTS, { retryAfter: 1 });
    const key = pathname === "/page" ? agentTokenOf(shown) : shown;

    if (pathname === "/mcp") return answerAgent(req, res, key);
    if (call) {
      if (req.method !== (call[1] ? "GET" : "POST"))
        return sendProblem(res, 405, "Use POST /calls or GET /calls/{id}.");
      return passSealedCall(relay, unread, key, call[1], req, res);
    }
    if (req.method === "GET") return streamCalls(relay, streams, key, req, res);
    if (!relay.hasPage(key)) return sendProblem(res, 409, "This tab is not connected.");
    const update = req.method === "POST" ? await readAs(agentUpdate, req) : undefined;
    if (!update)
      return sendProblem(res, 400, "Send the id of a call with its step, result or error.");
    relay.update(key, update);
    return sendNothing(res);
  }

  /** Reading a request fails when its sender breaks off, which must not end the service for everyone else. */
  return createServer(
    { requestTimeout: REQUEST_TIMEOUT_MS },
    (req, res) => void answer(req, res).catch(() => res.destroy()),
  );
}
