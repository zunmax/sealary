/** Pays scheduled runs when their window opens, and delivers USDC from other chains once Circle has signed it. It holds no
company keys: the contracts accept only what the employer or the sender approved. Two Friendbot-funded keys that exist
only in memory pay the fees, one for each job, so a long run never holds up a delivery. */
import { SealaryClient, walletActor } from "@sealary/sdk";
import { fundedSigner } from "service-kit/funded-signer";
import { reasonOf } from "service-kit/reason";

import { nowSeconds } from "./clock";
import { DB_PATH, HOST, PORT, SALARIES_A_DAY } from "./config";
import { deliverDueTransfers } from "./courier";
import { forgetUnfundedRuns, payDueRuns } from "./payer";
import { keeperServer } from "./server";
import { Store } from "./store";

const client = new SealaryClient();
const RUNS_POLL_MS = 5_000;
const TRANSFERS_POLL_MS = 2_000;
const FUNDING_POLL_MS = 5 * 60_000;

const store = new Store(DB_PATH);
const [payer, courier] = await Promise.all([
  fundedSigner(client.network),
  fundedSigner(client.network),
]);

/** The jobs handle a failed payment or delivery themselves; what still gets here, such as a full disk, may pass. */
async function repeat(job: () => Promise<void>, pauseMs: number): Promise<void> {
  try {
    await job();
  } catch (e) {
    console.error(`keeper: a job failed, retrying: ${reasonOf(e)}`);
  }
  setTimeout(() => void repeat(job, pauseMs), pauseMs);
}

keeperServer(client, store, { payer: payer.publicKey, salariesADay: SALARIES_A_DAY }).listen(
  PORT,
  HOST,
  () => {
    console.log(
      `keeper: paying scheduled runs from ${payer.publicKey} and delivering transfers from ${courier.publicKey} on http://${HOST}:${PORT}`,
    );
    void repeat(() => payDueRuns(client, walletActor(payer), store), RUNS_POLL_MS);
    void repeat(() => deliverDueTransfers(client, courier, store), TRANSFERS_POLL_MS);
    void repeat(async () => {
      store.forgetAccepted(nowSeconds());
      await forgetUnfundedRuns(client, store);
    }, FUNDING_POLL_MS);
  },
);
