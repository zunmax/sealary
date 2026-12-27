/** `npm run demo`: runs the demo once on Stellar testnet with its own indexer and relayer. With `--record` it also writes the
run to the guide "A real run". It ends with an exit code other than 0 when anything failed. */
import { startThrowawayServices } from "../throwaway-services";
import { runDemo } from "./flow";
import { Reporter } from "./output";
import { writeRecording } from "./recording";

const shouldRecord = process.argv.includes("--record");
const startedAt = Date.now();
const reporter = new Reporter();

try {
  console.log("Starting an indexer and a relayer for this run...");
  const services = await startThrowawayServices();
  try {
    await runDemo(reporter, services);
  } finally {
    await services.stop();
  }
} catch (e) {
  reporter.stopped(e);
}
reporter.summary((Date.now() - startedAt) / 1000);

if (shouldRecord && reporter.hasFailures) console.log("\nNothing was recorded, because it failed.");
else if (shouldRecord) console.log(`\nRecorded in ${await writeRecording(reporter.recordedRun())}`);

/** The threads of the proving library would keep the program running. */
process.exit(reporter.hasFailures ? 1 : 0);
