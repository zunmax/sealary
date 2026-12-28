/** `pnpm e2e`: checks everything Sealary does on Stellar testnet, with real proofs and its own indexer, relayer and keeper.
The parts run in order, because each uses what the earlier ones made. */
import { startThrowawayServices } from "../throwaway-services";
import { setUpAccounts } from "./accounts";
import { verifyActivity } from "./activity";
import { verifyAnotherRun } from "./another-run";
import { finish, stopped } from "./checks";
import { verifyConcurrentJoins } from "./concurrent-joins";
import { makeDeposit } from "./deposit";
import { saveDirectory } from "./directory";
import { verifyIndexer } from "./indexer";
import { verifyJoining } from "./joining";
import { verifyOfflineCrypto } from "./offline-crypto";
import { verifyOfflineWallet } from "./offline-wallet";
import { deployPayrollContract } from "./payroll";
import { cancelPayrollRun, openRun, payFirstBatch } from "./payroll-run";
import { verifyPaymentProofs } from "./payment-proofs";
import { verifyPostQuantumSwitch } from "./post-quantum";
import { verifyRelayer } from "./relayer";
import { verifyRevoke } from "./revoke";
import { verifySalaries } from "./salaries";
import { verifyScheduledRun } from "./scheduled-run";
import { verifySharedBooks } from "./shared-books";
import { createWorld } from "./setup";
import { verifyTakingBack } from "./taking-back";

console.log("Starting an indexer, a relayer and a keeper for this run...");
const services = await startThrowawayServices({ withKeeper: true });
const world = createWorld(services);
console.log(`token ${world.token}\nindexer ${world.history.indexerUrl}\n`);

try {
  await verifyOfflineCrypto(world);

  const accounts = await setUpAccounts(world);
  const afterDeposit = { ...accounts, ...(await makeDeposit(world, accounts)) };
  const afterDirectory = { ...afterDeposit, ...(await saveDirectory(world, accounts)) };
  const afterPayroll = {
    ...afterDirectory,
    ...(await deployPayrollContract(world, accounts)),
  };
  const afterRun = { ...afterPayroll, ...(await openRun(world, afterPayroll)) };
  const afterPay = { ...afterRun, ...(await payFirstBatch(world, afterRun)) };
  const afterJoining = { ...afterPay, ...(await verifyJoining(world, accounts)) };
  const afterSalaries = { ...afterJoining, ...(await verifySalaries(world, afterJoining)) };
  await cancelPayrollRun(world, afterSalaries);
  const afterBooks = { ...afterSalaries, ...(await verifySharedBooks(world, afterSalaries)) };
  await verifyRevoke(world, afterBooks);
  const afterActivity = { ...afterBooks, ...(await verifyActivity(world, afterBooks)) };
  await verifyIndexer(world, afterActivity);
  await verifyPaymentProofs(world, afterActivity);
  await verifyPostQuantumSwitch(world, afterActivity);
  await verifyScheduledRun(world, afterActivity);
  await verifyOfflineWallet(world, afterActivity);
  await verifyAnotherRun(world, afterActivity);
  await verifyConcurrentJoins(world);
  await verifyTakingBack(world, afterActivity);
  await verifyRelayer(world, afterActivity);
} catch (e) {
  stopped(e);
} finally {
  await Promise.all(Object.values(world.provers).map((p) => p.destroy()));
  await services.stop();
}
finish("e2e");
