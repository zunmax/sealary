import { Refused } from "service-kit/refused";

const DAY_MS = 86_400_000;
/** More than bad luck brings, such as a balance that changed at the same moment. */
const MOST_A_DAY = 5;

/** Counts the transactions that failed in a ledger or whose result is not known. The relayer pays for them, and nobody
else. */
export class Failures {
  /** When each failed, by the salary or the account that it was sent for. */
  private readonly times = new Map<string, number[]>();

  /** Refuses more for `payer` when too much of it failed in the last day. */
  check(payer: string): void {
    if (this.lately(payer).length >= MOST_A_DAY)
      throw new Refused(
        429,
        "Too many transactions of this account failed today. Try again tomorrow.",
        DAY_MS / 1000,
      );
  }

  note(payer: string): void {
    for (const known of [...this.times.keys()])
      if (this.lately(known).length === 0) this.times.delete(known);
    this.times.set(payer, [...this.lately(payer), Date.now()]);
  }

  private lately(payer: string): number[] {
    return (this.times.get(payer) ?? []).filter((time) => time > Date.now() - DAY_MS);
  }
}
