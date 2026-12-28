import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  MAX_PAYEES,
  PayrollClient,
  SALARIES_PER_TRANSACTION,
  contractWasmHash,
  sourceChain,
  walletBalances,
  type SealaryClient,
} from "@sealary/sdk";
import { StrKey } from "@stellar/stellar-sdk";
import { REQUEST_TIMEOUT_MS, sendJson, sendNothing, sendProblem } from "service-kit/http";
import { InProgress } from "service-kit/in-progress";
import { reasonOf } from "service-kit/reason";
import { Refused, parseAs, readJson } from "service-kit/refused";
import { RequestLimit, TOO_MANY_REQUESTS, longestWait, siteOf } from "service-kit/request-limit";
import { openerOf } from "service-kit/tally";
import { z } from "zod";

import { nowSeconds } from "./clock";
import { NotSeenYet, againWhileBehind } from "./late-node";
import { Room } from "./room";
import type { ScheduledRun, Store } from "./store";

/** The 8 payments of a run with 200 people take about 350 KB as base64. */
const MAX_BODY_BYTES = 1024 * 1024;
/** How many requests may be on their way at once, each with up to `MAX_BODY_BYTES`. */
const MAX_ARRIVING = { visitor: 20, site: 40, everyone: 200 };
const MAX_PAYMENTS = Math.ceil(MAX_PAYEES / SALARIES_PER_TRANSACTION);
/** The contract compares a window with the last ledger's close time, which runs a few seconds behind the clock. */
const LEDGER_LAG_SECONDS = 15;

const transferBody = z.object({
  domain: z.number().refine((domain) => sourceChain(domain) !== undefined),
  hash: z
    .string()
    .regex(/^0x[0-9a-f]{64}$/i)
    .toLowerCase(),
});

const contractId = z.string().refine((id) => StrKey.isValidContract(id));
/** What locks a salary to its person, as hex. */
const lock = z.string().regex(/^[0-9a-f]{64}$/);
const scheduleBody = z.object({
  payroll: contractId,
  runId: z.int().nonnegative(),
  payments: z
    .array(
      z.object({
        locks: z.array(lock).min(1).max(SALARIES_PER_TRANSACTION),
        data: z.string().transform((data) => new Uint8Array(Buffer.from(data, "base64"))),
      }),
    )
    .min(1)
    .max(MAX_PAYMENTS),
});
type Schedule = z.infer<typeof scheduleBody>;

const roomQuery = z.object({
  payroll: contractId,
  salaries: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().positive()),
});
const runQuery = z.object({
  payroll: contractId,
  runId: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative()),
});

/** Accepts a schedule only when the chain already approves every payment in it and would pay each one, and returns what to
store. A payroll calls the token and the registry its creator chose, and the keeper pays for whatever those do, so both have
to be the real ones. */
async function checkSchedule(
  client: SealaryClient,
  { payroll: id, runId, payments }: Schedule,
): Promise<ScheduledRun> {
  if ((await contractWasmHash(client, id)) !== client.deployment.payrollWasmHash)
    throw new Refused(400, "This is not a Sealary payroll.");
  const payroll = new PayrollClient(client, id);
  if ((await payroll.token()) !== client.deployment.token)
    throw new Refused(400, "This payroll pays in another token.");
  if ((await payroll.auditorRegistry()) !== client.deployment.auditorRegistry)
    throw new Refused(400, "This payroll uses another auditor registry.");
  if (runId >= (await payroll.runCount()))
    throw new NotSeenYet(404, "There is no run with this number.");
  const run = await payroll.run(runId);
  const [payees, hashes] = await Promise.all([payroll.payees(runId), payroll.schedule(runId)]);
  if (!payees || !hashes) throw new NotSeenYet(409, "This run takes no scheduled payments.");
  const locks = payments.flatMap((p) => p.locks);
  const isApproved =
    payments.length === hashes.length &&
    payments.every((p, i) => createHash("sha256").update(p.data).digest("hex") === hashes[i]) &&
    locks.length === payees.length &&
    locks.every((text, i) => text === payees[i]?.lock);
  if (!isApproved) throw new Refused(400, "These are not the payments this run was opened with.");
  /** Each payment is a transaction of the keeper, and other companies wait for it. */
  if (payments.length > Math.ceil(locks.length / SALARIES_PER_TRANSACTION))
    throw new Refused(400, "This run splits its salaries into more payments than they need.");
  /** The contract stores only a hash, so a run can be opened with payments that no money or no valid proof stands behind. */
  const paid = new Set(payees.filter((p) => p.isPaid).map((p) => p.lock));
  const unpaid = payments.filter((p) => !p.locks.some((text) => paid.has(text)));
  const escrow = await payroll.escrowCommitment();
  if (!escrow || !(await payroll.canPay(unpaid)))
    throw new NotSeenYet(400, "The payments of this run would fail, so nothing was scheduled.");
  return { payroll: id, runId, dueAt: run.opensAt + LEDGER_LAG_SECONDS, escrow, payments };
}

type KeeperOptions = {
  /** The account that pays the fees of scheduled payments. */
  payer: string;
  /** How many scheduled salaries all companies together can hand in a day. */
  salariesADay: number;
};

/** `POST /runs` takes `{ payroll, runId, payments: [{ locks, data }] }`, `data` in base64, and pays the run when it opens.
`GET /runs?payroll=&runId=` says whether it holds a run, and `GET /runs/room?payroll=&salaries=` whether it would take that
many. `POST /transfers` takes `{ domain, hash }` and delivers that transaction's USDC once Circle has signed it. */
export function keeperServer(
  client: SealaryClient,
  store: Store,
  { payer, salariesADay }: KeeperOptions,
): Server {
  const requests = new RequestLimit(60, 60);
  const arriving = new InProgress(MAX_ARRIVING);
  /** A made-up hash waits for two hours, so neither a visitor nor a site may fill the queue. */
  const transfers = [new RequestLimit(20, 3600), new RequestLimit(100, 3600, siteOf)];
  /** Checking the proofs of a run takes the RPC several seconds. */
  const schedules = [new RequestLimit(30, 3600), new RequestLimit(100, 3600, siteOf)];

  const room = new Room(store, salariesADay);
  const balance = async () => (await walletBalances(client, payer)).xlm;

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    /** The keeper knows nobody and keeps no secret, so any site may hand in what the chain already approves. */
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "content-type");
    try {
      const wait = requests.secondsToWait(req);
      if (wait > 0) throw new Refused(429, TOO_MANY_REQUESTS, wait);
      if (req.method === "OPTIONS") return sendNothing(res);
      if (req.method === "POST" && !arriving.add(req, req))
        throw new Refused(429, TOO_MANY_REQUESTS, 1);
      /** The path is exactly what the client sent, so it may not be a valid URL, such as "//". */
      const url = URL.parse(req.url ?? "/", "http://keeper");
      if (!url) throw new Refused(400, "The path is not valid.");
      const route = `${req.method} ${url.pathname}`;
      if (route === "GET /health") return sendJson(res, 200, { ok: true });
      if (route === "POST /transfers") {
        const waitToAdd = longestWait(transfers, req);
        if (waitToAdd > 0)
          throw new Refused(
            429,
            "You handed in too many transfers. Try again later, or deliver it in the app.",
            waitToAdd,
          );
        const transfer = parseAs(
          transferBody,
          await readJson(req, MAX_BODY_BYTES),
          "Send the chain's domain and the hash of the transaction that sent the USDC.",
        );
        if (!store.addTransfer(transfer, nowSeconds()))
          throw new Refused(
            503,
            "Too many transfers are waiting. Try again later, or deliver it in the app.",
          );
        return sendJson(res, 201, { ok: true });
      }
      if (route === "GET /runs/room") {
        const { payroll, salaries } = parseAs(
          roomQuery,
          Object.fromEntries(url.searchParams),
          "Send a payroll address and a number of salaries.",
        );
        room.check(openerOf(req), payroll, salaries, await balance());
        return sendJson(res, 200, { ok: true });
      }
      if (route === "GET /runs") {
        const { payroll, runId } = parseAs(
          runQuery,
          Object.fromEntries(url.searchParams),
          "Send a payroll address and a run number.",
        );
        return sendJson(res, 200, { isHeld: store.holds(payroll, runId) });
      }
      if (route !== "POST /runs") throw new Refused(404, "There is nothing at this path.");
      const waitToSchedule = longestWait(schedules, req);
      if (waitToSchedule > 0)
        throw new Refused(
          429,
          "Too many runs were scheduled from your network. Try again later.",
          waitToSchedule,
        );
      const schedule = parseAs(
        scheduleBody,
        await readJson(req, MAX_BODY_BYTES),
        `Send a payroll address, a run number and 1 to ${MAX_PAYMENTS} payments, each with up to ${SALARIES_PER_TRANSACTION} locks and its data.`,
      );
      const salaries = schedule.payments.reduce((sum, { locks }) => sum + locks.length, 0);
      const opener = openerOf(req);
      const [run, held] = await Promise.all([
        againWhileBehind(() => checkSchedule(client, schedule)),
        balance(),
      ]);
      /** Sending a run again must not renew the place it takes up. */
      if (store.isWaiting(run)) return sendJson(res, 201, { ok: true });
      /** Nothing is awaited from here on, so two requests cannot both take the last room. */
      room.check(opener, run.payroll, salaries, held);
      room.take(opener, run, salaries);
      return sendJson(res, 201, { ok: true });
    } catch (e) {
      if (e instanceof Refused) {
        sendProblem(res, e.status, e.message, { retryAfter: e.retryAfter });
        return;
      }
      const id = sendProblem(res, 502, "The network did not answer. Try again in a moment.");
      console.error(`keeper: request ${id} failed: ${reasonOf(e)}`);
    }
  }

  return createServer({ requestTimeout: REQUEST_TIMEOUT_MS }, (req, res) => void answer(req, res));
}
