import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

export type RecordedAccount = { name: string; address: string; about: string };

export type RecordedStep = {
  title: string;
  text: string;
  /** Empty when there is nothing to say, like `staysHidden`. */
  everyoneSees: string;
  staysHidden: string;
  /** Their hashes. */
  transactions: string[];
};

export type RecordedRefusal = { title: string; reason: string };

/** What `apps/web/lib/docs/recorded-run.ts` reads. */
export type RecordedRun = {
  recordedAt: string;
  accounts: RecordedAccount[];
  steps: RecordedStep[];
  refused: RecordedRefusal[];
  checks: string[];
};

const RECORDING = resolve(import.meta.dirname, "../../apps/web/lib/docs/recorded-run.json");

/** Writes `run` where the guide "A real run" reads it, and returns the path. */
export async function writeRecording(run: RecordedRun): Promise<string> {
  await writeFile(RECORDING, `${JSON.stringify(run, null, 2)}\n`);
  return RECORDING;
}
