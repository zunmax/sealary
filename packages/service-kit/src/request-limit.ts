import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";

/** The most visitors remembered at a time, which bounds the memory they take. */
const MAX_VISITORS = 50_000;

const isThisComputer = (address: string): boolean =>
  address === "::1" || address.startsWith("127.");

const withoutMapping = (address: string): string =>
  address.trim().replace(/^::ffff:(?=\d+\.)/i, "");

/** The first `count` groups of an IPv6 address, so that moving within that network changes nothing. An IPv4 address stays. */
function networkOf(address: string, count: number): string {
  if (isIP(address) !== 6) return address;
  const [head = "", tail] = address.toLowerCase().replace(/%.*$/, "").split("::");
  const groups = head === "" ? [] : head.split(":");
  const after = tail ? tail.split(":") : [];
  const filled =
    tail === undefined
      ? groups
      : [
          ...groups,
          ...Array<string>(Math.max(0, 8 - groups.length - after.length)).fill("0"),
          ...after,
        ];
  return filled
    .slice(0, count)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

/** The address that sent `req`. Only a proxy on this computer is believed about the address it forwards. Of the addresses
listed, it added the last one itself, and the visitor may have made up the others. */
function addressOf(req: IncomingMessage): string {
  const direct = withoutMapping(req.socket.remoteAddress ?? "");
  const listed = String(req.headers["x-forwarded-for"] ?? "").split(",");
  const forwarded = withoutMapping(listed.at(-1) ?? "");
  return isThisComputer(direct) && isIP(forwarded) ? forwarded : direct;
}

/** Who sent `req`. Of an IPv6 address it is the /64 network, which is what one customer usually gets. */
export const visitorOf = (req: IncomingMessage): string => networkOf(addressOf(req), 4);

/** The site that `req` came from. Of an IPv6 address it is the /48 network, which holds 65,536 visitors and which one
person can get for free. */
export const siteOf = (req: IncomingMessage): string => networkOf(addressOf(req), 3);

/** Counts all requests together. */
export const everyone = (): string => "everyone";

type Allowance = { left: number; at: number };

/** Lets each visitor, or whatever `senderOf` tells apart, send `requests` at once, and that many again over every `seconds`.
Addresses are kept in memory only. */
export class RequestLimit {
  /** The visitor seen longest ago is first. */
  private readonly visitors = new Map<string, Allowance>();

  constructor(
    private readonly requests: number,
    private readonly seconds: number,
    private readonly senderOf: (req: IncomingMessage) => string = visitorOf,
  ) {}

  /** Counts `req`. Returns 0 when its sender may make it, or how many seconds until they may. */
  secondsToWait(req: IncomingMessage): number {
    const visitor = this.senderOf(req);
    const now = performance.now() / 1000;
    const { left, at } = this.visitors.get(visitor) ?? { left: this.requests, at: now };
    const refilled = Math.min(this.requests, left + ((now - at) * this.requests) / this.seconds);
    const isAllowed = refilled >= 1;
    this.visitors.delete(visitor);
    this.visitors.set(visitor, { left: isAllowed ? refilled - 1 : refilled, at: now });
    const [oldest] = this.visitors.keys();
    if (this.visitors.size > MAX_VISITORS && oldest !== undefined) this.visitors.delete(oldest);
    return isAllowed ? 0 : Math.ceil(((1 - refilled) * this.seconds) / this.requests);
  }
}

/** Counts `req` at each of `limits`. Returns 0 when all of them allow it, or how many seconds until they do. */
export const longestWait = (limits: RequestLimit[], req: IncomingMessage): number =>
  Math.max(...limits.map((limit) => limit.secondsToWait(req)));

export const TOO_MANY_REQUESTS = "Too many requests. Try again in a minute.";
