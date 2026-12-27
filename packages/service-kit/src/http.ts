import { randomUUID } from "node:crypto";
import { STATUS_CODES, type IncomingMessage, type ServerResponse } from "node:http";

/** How long a request may take to arrive. What has arrived of it takes up memory until then. */
export const REQUEST_TIMEOUT_MS = 30_000;

function send(res: ServerResponse, status: number, contentType: string, body: unknown): void {
  res.writeHead(status, { "content-type": contentType, "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

export const sendJson = (res: ServerResponse, status: number, body: unknown): void =>
  send(res, status, "application/json", body);

export function sendNothing(res: ServerResponse): void {
  res.writeHead(204, { "cache-control": "no-store" });
  res.end();
}

type ProblemOptions = {
  /** Seconds until the same request can succeed. */
  retryAfter?: number;
  /** A name for the problem that programs can compare. */
  problem?: string;
};

/** Answers with an error in the format of RFC 9457. Returns the id it carries, which belongs in the log beside the cause. */
export function sendProblem(
  res: ServerResponse,
  status: number,
  detail: string,
  { retryAfter, problem }: ProblemOptions = {},
): string {
  const id = randomUUID();
  if (retryAfter) res.setHeader("retry-after", retryAfter);
  send(res, status, "application/problem+json", {
    type: "about:blank",
    title: STATUS_CODES[status],
    status,
    detail,
    instance: `urn:uuid:${id}`,
    problem,
  });
  return id;
}

/** The body of `req` as text, or `null` when it is longer than `maxBytes`. */
export async function readBody(req: IncomingMessage, maxBytes: number): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** The JSON in `text`; `null` when it is not JSON, so the schema that checks it reports it like a wrong field. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
