/** The steps of the demo, in order. */
import { DEPLOYMENT, SalariesProver, SealaryClient, TESTNET } from "@sealary/sdk";
import {
  claimCircuit,
  registerCircuit,
  setSpenderCircuit,
  spenderTransferCircuit,
  withdrawCircuit,
} from "@sealary/sdk/circuits";
import { CircuitProver, IndexerClient } from "@sealary/sdk/token";

import type { ThrowawayServices } from "../throwaway-services";
import { convertUsdc, createPayroll, openAccount, paySalary, shareBooks } from "./company";
import { addSalary, cashOut, join } from "./employee";
import type { Reporter } from "./output";
import { type Context, meetPeople } from "./people";

/** The older history grows every day, and a slow connection needs several minutes for it. */
const INDEXER_TIMEOUT_MS = 600_000;
const POLL_MS = 3000;
/** The SDK reads the oldest ledgers that the network's server still has from the indexer too, as they may go any moment. */
const OVERLAP_LEDGERS = 60;

/** The network's server keeps about 7 days of events. Waits until the indexer has read those from before. */
async function waitForIndexer({ client, reporter }: Context, indexerUrl: string): Promise<void> {
  const indexer = new IndexerClient({ baseUrl: indexerUrl });
  const { oldestLedger } = await client.server.getHealth();
  if (client.deployment.fromLedger >= oldestLedger + OVERLAP_LEDGERS) return;
  reporter.note("The indexer reads the older history of the contracts...");
  const deadline = Date.now() + INDEXER_TIMEOUT_MS;
  while ((await indexer.health()).latestSyncedLedger < oldestLedger + OVERLAP_LEDGERS) {
    if (Date.now() > deadline) throw new Error("The indexer did not finish in time.");
    await new Promise((next) => setTimeout(next, POLL_MS));
  }
}

/** Throws when something fails that the next steps need. */
export async function runDemo(
  reporter: Reporter,
  { indexerUrl, relayerUrl }: ThrowawayServices,
): Promise<void> {
  const client = new SealaryClient(DEPLOYMENT, TESTNET, reporter.transaction);
  const provers = {
    register: new CircuitProver(registerCircuit, { zk: true }),
    setSpender: new CircuitProver(setSpenderCircuit, { zk: true }),
    salaries: new SalariesProver(spenderTransferCircuit),
    claim: new CircuitProver(claimCircuit, { zk: true }),
    withdraw: new CircuitProver(withdrawCircuit, { zk: true }),
  };
  const context = { reporter, client, history: { client, indexerUrl }, relayerUrl, provers };
  try {
    await waitForIndexer(context, indexerUrl);
    const people = await meetPeople(context);
    const { company, employee } = people;
    await openAccount(context, company);
    await convertUsdc(context, company);
    await createPayroll(context, company);
    await paySalary(context, people);
    const salary = await join(context, employee);
    await addSalary(context, people, salary);
    await cashOut(context, people);
    await shareBooks(context, people);
  } finally {
    await Promise.all(Object.values(provers).map((prover) => prover.destroy()));
  }
}
