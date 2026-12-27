import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { z } from "zod";

import {
  base64url,
  concatBytes,
  decrypt,
  encrypt,
  fromBase64url,
  utf8,
} from "../crypto/encryption";
import { parseJsonBytes } from "../stellar/outside-data";
import { agentCall, agentUpdate, type AgentCall, type AgentUpdate } from "./agent-tools";

const SECRET_BYTES = 32;
const TOKEN_BYTES = 32;
/** A private key looks different from a plain one, so neither the tab nor the server can take one for the other. */
const PRIVATE_PREFIX = "private_";
const DOMAIN = "sealary/agent-channel/v1";
/** How far the clocks of the agent's and the tab's computers may be apart, plus the time on the way. */
const MAX_AGE_MS = 5 * 60_000;

/** Whether the messages of the connection with this key are encrypted, so that the service cannot read them. */
export const isPrivateAgentKey = (key: string): boolean => key.startsWith(PRIVATE_PREFIX);

const secretOf = (key: string): Uint8Array | null =>
  fromBase64url(isPrivateAgentKey(key) ? key.slice(PRIVATE_PREFIX.length) : key);

/** A new secret for connecting AI agents, which never leaves the browser that made it. */
export const newConnectionSecret = (isPrivate: boolean): string =>
  `${isPrivate ? PRIVATE_PREFIX : ""}${base64url(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)))}`;

/** What the service calls the connection whose tab shows it `pageToken`. */
export const agentTokenOf = (pageToken: string): string => base64url(sha256(utf8(pageToken)));

/** What the two ends of a connection through the MCP service hold. */
export type Connection = {
  /** What an agent connects with. The MCP service receives a plain one and reads every message. It never receives a private
  one, which only the tab and the `@sealary/agent` program on the owner's computer hold. */
  agentKey: string;
  /** Shows the service that this is the tab. It cannot be derived from the agent key, so no agent can answer for the tab. */
  pageToken: string;
};

/** Both ends of the connection of a secret from {@link newConnectionSecret}. */
export function connectionOf(secret: string): Connection {
  const bytes = secretOf(secret);
  if (bytes?.length !== SECRET_BYTES) throw new Error("This connection secret is damaged.");
  const derive = (use: string) => hkdf(sha512, bytes, utf8(DOMAIN), utf8(use), SECRET_BYTES);
  const pageToken = base64url(derive("page"));
  const token = agentTokenOf(pageToken);
  if (!isPrivateAgentKey(secret)) return { agentKey: token, pageToken };
  const both = concatBytes(derive("messages"), fromBase64url(token) ?? new Uint8Array());
  return { agentKey: `${PRIVATE_PREFIX}${base64url(both)}`, pageToken };
}

/** A call as `@sealary/agent` made it. `id` is its own, not the one the service gives the sealed message. */
const timedCall = agentCall.extend({ at: z.number() });

/** What both ends of a private connection read from its agent key. */
export type AgentChannel = {
  /** Names the connection to the service in place of the key. */
  token: string;
  sealCall(call: AgentCall): Promise<string>;
  /** Throws when the message was not made with this key. `isFresh` is false for one too old to act on. */
  openCall(sealed: string): Promise<{ call: AgentCall; isFresh: boolean }>;
  sealUpdate(update: AgentUpdate): Promise<string>;
  /** Throws when the message was not made with this key, or is about another call than `id`. */
  openUpdate(id: string, sealed: string): Promise<AgentUpdate>;
};

/** The private connection of an agent `key`, or `null` when it is not a private key. */
export function agentChannel(key: string): AgentChannel | null {
  const both = isPrivateAgentKey(key) ? secretOf(key) : null;
  if (both?.length !== SECRET_BYTES + TOKEN_BYTES) return null;
  const messages = both.subarray(0, SECRET_BYTES);

  /** `kind` is authenticated, so the service cannot pass a call off as an answer or an answer as one to another call. */
  const seal = async (kind: string, message: unknown) =>
    base64url(await encrypt(messages, utf8(kind), utf8(JSON.stringify(message))));
  const open = async <T>(kind: string, schema: z.ZodType<T>, sealed: string): Promise<T> => {
    const data = fromBase64url(sealed);
    if (!data) throw new Error("This message is damaged.");
    return parseJsonBytes(schema, await decrypt(messages, utf8(kind), data));
  };

  return {
    token: base64url(both.subarray(SECRET_BYTES)),
    sealCall: (call) =>
      seal("call", { ...call, at: Date.now() } satisfies z.infer<typeof timedCall>),
    async openCall(sealed) {
      const { at, ...call } = await open("call", timedCall, sealed);
      return { call, isFresh: Math.abs(Date.now() - at) <= MAX_AGE_MS };
    },
    sealUpdate: (update) => seal(`update/${update.id}`, update),
    openUpdate: (id, sealed) => open(`update/${id}`, agentUpdate, sealed),
  };
}
