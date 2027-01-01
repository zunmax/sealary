import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  KEYS_PER_TRANSACTION,
  SEALED_KEY_BYTES,
  SimulationError,
  TOKEN_ERRORS,
  TransactionError,
  base64,
  claimableNumber,
  contractWasmHash,
  isGenuineCode,
  joinArgs,
  signedPaymentCode,
  waitingKey,
  WAITING_KEYS_PER_REQUEST,
  type SealaryClient,
  type TransactionStatus,
} from "@sealary/sdk";
import { xdr } from "@stellar/stellar-sdk";
import { REQUEST_TIMEOUT_MS, sendJson, sendNothing, sendProblem } from "service-kit/http";
import { InProgress } from "service-kit/in-progress";
import { reasonOf } from "service-kit/reason";
import { Refused, parseAs, readJson } from "service-kit/refused";
import {
  RequestLimit,
  TOO_MANY_REQUESTS,
  everyone,
  longestWait,
  siteOf,
  visitorOf,
} from "service-kit/request-limit";
import { parseContractErrorCode } from "stellar-confidential-token-sdk";
import { z } from "zod";

import { nowSeconds } from "./clock";
import { Failures } from "./failures";
import type { KeyHandOver } from "./key-hand-over";
import { relayedCall, type RelayedCall } from "./relayed-call";
import type { Sender } from "./sender";
import type { Store } from "./store";

/** A signed call holds its proof twice, and a new account comes with a claim, which make about 70 KB as base64. */
const MAX_BODY_BYTES = 96 * 1024;
const MAX_CODE_BYTES = 1024;
const MAX_KEYS_BYTES = 8 * 1024;
const MAX_WAITING_KEYS_BYTES = 16 * 1024;
/** How many requests may be on their way at once, each with up to `MAX_BODY_BYTES`. */
const MAX_ARRIVING = { visitor: 20, site: 40, everyone: 200 };
const DAY_SECONDS = 86_400;
const ALREADY_JOINED = 5;

const relayBody = z.object({ operation: z.string(), claim: z.string().optional() });
const keysBody = z.object({
  sealed: z
    .base64()
    .transform((text) => new Uint8Array(Buffer.from(text, "base64")))
    .refine(
      ({ length }) =>
        length > 0 &&
        length % SEALED_KEY_BYTES === 0 &&
        length <= KEYS_PER_TRANSACTION * SEALED_KEY_BYTES,
    ),
});
/** A company has one key for each person, and with more for one slot, a single request could fill it. */
const waitingKeysBody = z.object({
  keys: z
    .array(waitingKey)
    .min(1)
    .max(WAITING_KEYS_PER_REQUEST)
    .refine((keys) => new Set(keys.map(({ slot }) => slot)).size === keys.length),
});

const NO_SALARY = "The relayer creates an account only when a paid salary waits for it.";

/** The answer to a request whose transaction did not succeed, by what is known about it. */
const FAILURE_ANSWERS: Record<
  TransactionStatus,
  { status: number; detail: string; retryAfter?: number }
> = {
  refused: {
    status: 503,
    detail: "The network did not take this, so nothing was sent. Try again in a moment.",
    retryAfter: 5,
  },
  failed: { status: 409, detail: "This failed on Stellar, so nothing changed. Try again." },
  unknown: {
    status: 502,
    detail:
      "The relayer could not confirm this, and it may have gone through. Look at your history before you send money again.",
  },
};
/** The answer to any other failure, such as a read from Stellar that is needed before a transaction is sent. */
const NO_ANSWER = {
  status: 502,
  detail: "The network did not answer. Try again in a moment.",
  retryAfter: 5,
};

function parseClaim(text: string | undefined): xdr.ScVal {
  try {
    if (text !== undefined) return xdr.ScVal.fromXdr(text, "base64");
  } catch {
    /** Answered below, like a claim that is missing. */
  }
  throw new Refused(400, NO_SALARY);
}

/** How often something free that needs no paid salary can be asked for in a day: by one visitor, by a site and by everyone.
The last two stop someone with many addresses. */
const dailyLimits = (visitor: number, site: number, all: number): RequestLimit[] => [
  new RequestLimit(visitor, DAY_SECONDS, visitorOf),
  new RequestLimit(site, DAY_SECONDS, siteOf),
  new RequestLimit(all, DAY_SECONDS, everyone),
];

function count(limits: RequestLimit[], req: IncomingMessage, problem: string): void {
  for (const limit of limits) {
    const wait = limit.secondsToWait(req);
    if (wait > 0) throw new Refused(429, problem, wait);
  }
}

/** `POST /relay` takes `{ operation, claim }`, calls that a Sealary account signed, as base64 XDR, and answers once `sender`
has them in a ledger. `/join` does it for a payment code. `/reading-keys` queues sealed keys for the next rounds, and
`/waiting-keys` keeps keys until their owner joins. `/accounts/{address}` tells what is free. No request is logged. */
export function relayerServer(
  client: SealaryClient,
  store: Store,
  sender: Sender,
  handOver: KeyHandOver,
): Server {
  /** A page asks for its free transactions every 30 seconds, and a whole office can share one address. */
  const requests = new RequestLimit(1_200, 60);
  const arriving = new InProgress(MAX_ARRIVING);
  const relays = [new RequestLimit(20, 60), new RequestLimit(100, 60, siteOf)];
  const failures = new Failures();
  /** Each person joins once, and those of an office often share an address. */
  const joins = dailyLimits(100, 500, 5_000);
  /** One call hands in the keys of up to 50 people, and a company makes one when new people joined. The keys of all calls
  take turns in the rounds, so each call makes the others wait longer. */
  const keyCalls = dailyLimits(10, 20, 500);
  /** One call leaves the keys for up to 50 people. Each key can cost network fees later, and takes up space until then. */
  const waitingKeyCalls = dailyLimits(20, 100, 500);
  /** Whose calls are on their way. A second one of an account would be proven on the same balance and fail. */
  const busy = new Set<string>();

  /** Sends `call` for `site`, and returns the hash of its transaction. */
  async function send(call: RelayedCall, claim: string | undefined, site: string): Promise<string> {
    const { payer, allow } = await allowance(call, claim);
    failures.check(payer);
    /** Anyone can name an account that is not theirs. This fails without its signature, before it holds up the owner. */
    await sender.check(call.operation);
    if (busy.has(call.account))
      throw new Refused(409, "The last transaction of this account is still on its way.");
    busy.add(call.account);
    try {
      const hash = await sender.send(call.operation, site, allow);
      if (call.terms === "salary") store.salaryAdded(hash);
      return hash;
    } catch (e) {
      if (e instanceof TransactionError) noteFailure(call, payer, e);
      throw e;
    } finally {
      busy.delete(call.account);
    }
  }

  /** What the network refused cost nothing, so it uses up nothing either. When the result of a salary is not known, the
  token's log decides later. */
  function noteFailure(
    { account, terms }: RelayedCall,
    payer: string,
    { status, hash }: TransactionError,
  ): void {
    if (terms === "salary" && status !== "unknown") store.salaryFailed(hash);
    if (status !== "refused") failures.note(payer);
    else if (terms === "free") store.giveBackFreeTransaction(account);
  }

  /** Checks what `call` needs before it is sent. `payer` is what pays for it, a salary or an account, and `allow` uses up its
  allowance, or refuses, at the last moment. It gets the hash of the transaction. */
  async function allowance(
    { account, terms }: RelayedCall,
    claim: string | undefined,
  ): Promise<{ payer: string; allow: (hash: string) => void }> {
    if (terms === "newAccount") {
      const spent = await claimableNumber(client, account, parseClaim(claim));
      if (!spent) throw new Refused(403, NO_SALARY);
      return {
        payer: spent,
        allow: () => {
          if (!store.useForAccount(spent, account)) throw new Refused(403, NO_SALARY);
        },
      };
    }
    if ((await contractWasmHash(client, account)) !== client.deployment.accountWasmHash)
      throw new Refused(400, "This is not a Sealary account.");
    return {
      payer: account,
      allow: (hash) => {
        if (terms === "salary") store.salarySent(hash, account, nowSeconds());
        if (terms === "free" && !store.takeFreeTransaction(account))
          throw new Refused(
            403,
            "This account has no free transactions left. Send it with the fee.",
          );
      },
    };
  }

  async function relay(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const wait = longestWait(relays, req);
    if (wait > 0) throw new Refused(429, TOO_MANY_REQUESTS, wait);
    const site = siteOf(req);
    const { operation, claim } = parseAs(
      relayBody,
      await readJson(req, MAX_BODY_BYTES),
      "Send an operation as base64 XDR.",
    );
    const hash = await send(relayedCall(client, operation), claim, site);
    sendJson(res, 200, { hash });
  }

  async function join(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const site = siteOf(req);
    const signed = parseAs(
      signedPaymentCode,
      await readJson(req, MAX_CODE_BYTES),
      "Send a wallet, its payment code and its signature.",
    );
    if (!isGenuineCode(client, signed))
      throw new Refused(400, "The wallet did not sign this payment code.");
    count(joins, req, "Too many new people joined Sealary today. Try again later.");
    try {
      await sender.callToken("join", joinArgs(signed), site);
    } catch (e) {
      /** The code of a wallet never changes, so what was asked for is done. */
      if (!(e instanceof SimulationError) || parseContractErrorCode(e.message) !== ALREADY_JOINED)
        throw e;
    }
    /** The answer waits for the round, so that the salaries which wait for this person show right away. */
    await handOver.run();
    sendJson(res, 200, {});
  }

  async function leaveKeys(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { keys } = parseAs(
      waitingKeysBody,
      await readJson(req, MAX_WAITING_KEYS_BYTES),
      `Send 1 to ${WAITING_KEYS_PER_REQUEST} waiting keys, each for another slot.`,
    );
    count(waitingKeyCalls, req, "Too many keys were left today. Try again later.");
    store.leaveKeys(keys, nowSeconds());
    /** Always the same answer, or anyone could learn from it whether other companies left keys for these people. */
    sendJson(res, 200, {});
  }

  async function passKeys(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { sealed } = parseAs(
      keysBody,
      await readJson(req, MAX_KEYS_BYTES),
      `Send 1 to ${KEYS_PER_TRANSACTION} sealed keys as base64.`,
    );
    count(keyCalls, req, "Too many keys were passed on today. Try again later.");
    const keys = Array.from({ length: sealed.length / SEALED_KEY_BYTES }, (_, i) =>
      base64(sealed.subarray(i * SEALED_KEY_BYTES, (i + 1) * SEALED_KEY_BYTES)),
    );
    store.queueKeys(keys, nowSeconds());
    sendJson(res, 200, {});
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const wait = requests.secondsToWait(req);
    if (wait > 0) throw new Refused(429, TOO_MANY_REQUESTS, wait);
    if (req.method === "OPTIONS") return sendNothing(res);
    if (req.method === "POST" && !arriving.add(req, req))
      throw new Refused(429, TOO_MANY_REQUESTS, 1);
    /** The path is exactly what the client sent, so it may not be a valid URL, such as "//". */
    const url = URL.parse(req.url ?? "/", "http://relayer");
    if (!url) throw new Refused(400, "The path is not valid.");
    const [, account] = /^\/accounts\/(C[A-Z2-7]{55})$/.exec(url.pathname) ?? [];
    if (req.method === "GET" && account)
      return sendJson(res, 200, { freeTransactions: store.freeTransactions(account) });
    switch (`${req.method} ${url.pathname}`) {
      case "GET /health":
        return sendJson(res, 200, { ok: true });
      case "POST /join":
        return join(req, res);
      case "POST /reading-keys":
        return passKeys(req, res);
      case "POST /waiting-keys":
        return leaveKeys(req, res);
      case "POST /relay":
        return relay(req, res);
      default:
        throw new Refused(404, "There is nothing at this path.");
    }
  }

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    /** Everything here is public, sealed or signed by its owner, so any site may read it and hand it in. */
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "content-type");
    try {
      await route(req, res);
    } catch (e) {
      if (e instanceof Refused) {
        sendProblem(res, e.status, e.message, { retryAfter: e.retryAfter });
        return;
      }
      if (e instanceof SimulationError) {
        const code =
          e.contract === client.deployment.token ? parseContractErrorCode(e.message) : null;
        sendProblem(
          res,
          409,
          TOKEN_ERRORS[code ?? 0] ??
            "Something changed since this was signed, so nothing was sent. Try again.",
        );
        return;
      }
      const { status, detail, retryAfter } =
        e instanceof TransactionError ? FAILURE_ANSWERS[e.status] : NO_ANSWER;
      const id = sendProblem(res, status, detail, { retryAfter });
      console.error(`relayer: request ${id} failed: ${reasonOf(e)}`);
    }
  }

  return createServer({ requestTimeout: REQUEST_TIMEOUT_MS }, (req, res) => void answer(req, res));
}
