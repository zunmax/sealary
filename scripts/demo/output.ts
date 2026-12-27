import { styleText } from "node:util";

import type { RecordedAccount, RecordedRefusal, RecordedRun, RecordedStep } from "./recording";

const LINE_WIDTH = 100;
const TRANSACTION_URL = "https://stellar.expert/explorer/testnet/tx/";

/** `styleText` leaves the color out where the output is not a terminal. */
const bold = (text: string) => styleText("bold", text);
const dim = (text: string) => styleText("dim", text);
const green = (text: string) => styleText("green", text);
const red = (text: string) => styleText("red", text);

/** Breaks `text` between words, and indents each line by `indent` spaces. */
function wrapped(text: string, indent: number): string {
  const lines = [""];
  for (const word of text.split(" ")) {
    const line = lines.at(-1) ?? "";
    if (line && indent + line.length + 1 + word.length > LINE_WIDTH) lines.push(word);
    else lines[lines.length - 1] = line ? `${line} ${word}` : word;
  }
  return lines.map((line) => " ".repeat(indent) + line).join("\n");
}

/** Prints the run while it happens, and keeps the same words for the recording. */
export class Reporter {
  private readonly accounts: RecordedAccount[] = [];
  private readonly steps: RecordedStep[] = [];
  private readonly refused: RecordedRefusal[] = [];
  private readonly checks: string[] = [];
  private failed = 0;

  heading(text: string): void {
    console.log(`\n${bold(text)}`);
  }

  note(text: string): void {
    console.log(dim(wrapped(text, 2)));
  }

  account(account: RecordedAccount): void {
    this.accounts.push(account);
    console.log(`  ${account.name.padEnd(20)}${account.address}`);
    console.log(dim(wrapped(account.about, 22)));
  }

  async step(about: Omit<RecordedStep, "transactions">, run: () => Promise<void>): Promise<void> {
    this.steps.push({ ...about, transactions: [] });
    this.heading(about.title);
    console.log(wrapped(about.text, 2));
    if (about.everyoneSees) console.log(wrapped(`Everyone can see: ${about.everyoneSees}`, 2));
    if (about.staysHidden) console.log(wrapped(`Stays private: ${about.staysHidden}`, 2));
    await run();
  }

  /** Files a transaction under the step that runs. */
  readonly transaction = (hash: string): void => {
    this.steps.at(-1)?.transactions.push(hash);
    console.log(dim(`  ${TRANSACTION_URL}${hash}`));
  };

  check(statement: string, isTrue: boolean): void {
    if (isTrue) this.checks.push(statement);
    else this.failed++;
    console.log(`  ${isTrue ? green("ok") : red("FAILED")}  ${statement}`);
  }

  /** Something that must not work, and did not. */
  refusal(refusal: RecordedRefusal): void {
    this.refused.push(refusal);
    console.log(`  ${green("refused")}  ${refusal.title}`);
    console.log(dim(wrapped(refusal.reason, 11)));
  }

  /** An error that ended the run early. */
  stopped(error: unknown): void {
    this.failed++;
    console.log(`\n${red("Stopped:")} ${error instanceof Error ? error.message : String(error)}`);
  }

  get hasFailures(): boolean {
    return this.failed > 0;
  }

  summary(seconds: number): void {
    this.heading("All transactions");
    for (const { title, transactions } of this.steps) {
      if (transactions.length === 0) continue;
      console.log(`  ${title}`);
      for (const hash of transactions) console.log(dim(`    ${TRANSACTION_URL}${hash}`));
    }
    const passed = this.checks.length + this.refused.length;
    const result = `${passed} passed, ${this.failed} failed`;
    const colored = this.hasFailures ? red(result) : green(result);
    console.log(`\ndemo: ${colored} in ${Math.round(seconds)} seconds`);
  }

  recordedRun(): RecordedRun {
    return {
      recordedAt: new Date().toISOString(),
      accounts: this.accounts,
      steps: this.steps,
      refused: this.refused,
      checks: this.checks,
    };
  }
}
