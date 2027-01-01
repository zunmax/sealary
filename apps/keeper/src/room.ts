import { Refused } from "service-kit/refused";
import { Tally, type Opener } from "service-kit/tally";

import { nowSeconds } from "./clock";
import type { ScheduledRun, Store } from "./store";

/** Enough for two full runs. */
const COMPANY_SALARIES_A_DAY = 400;
/** XLM, in stroops, that sending one salary takes at most; on testnet three of them took 0.63 XLM. */
const SALARY_COST = 2_500_000n;
/** How many runs of one visitor and of one site may wait for their payday. */
const WAITING_RUNS = { visitor: 30, site: 100, everyone: Infinity };

const DAY_SECONDS = 24 * 3600;

type Run = Pick<ScheduledRun, "payroll" | "runId">;
type Taken = Run & { opener: Opener; salaries: number; at: number };

/** One person can have any number of payrolls, so neither a visitor nor a site gets the whole of `salaries`. */
const sharesOf = (salaries: number) => ({
  visitor: Math.max(COMPANY_SALARIES_A_DAY, Math.floor(salaries / 5)),
  site: Math.max(COMPANY_SALARIES_A_DAY, Math.floor((salaries * 2) / 5)),
  everyone: Infinity,
});

const nameOf = ({ payroll, runId }: Run): string => `${payroll} ${runId}`;

/** How many more salaries the keeper takes, and from whom. */
export class Room {
  /** What was taken in the last day or still waits, and from whom. It stays in memory only. */
  private taken: Taken[] = [];

  constructor(
    private readonly store: Store,
    /** How many salaries all companies together can hand in a day. */
    private readonly salariesADay: number,
  ) {}

  /** Refuses `salaries` more salaries for `payroll` when a limit would be passed or the keeper's XLM, `balance`, would run
  out. */
  check(opener: Opener, payroll: string, salaries: number, balance: bigint): void {
    const now = nowSeconds();
    const upcoming = new Set(this.store.upcoming(now).map(nameOf));
    const accepted = new Set(this.store.accepted(now).map(nameOf));
    this.taken = this.taken.filter((run) => accepted.has(nameOf(run)) || upcoming.has(nameOf(run)));
    /** The next run of a payroll replaces the one that waits. */
    const isReplaced = (run: Taken) => run.payroll === payroll && upcoming.has(nameOf(run));
    const others = this.taken.filter((run) => !isReplaced(run));

    const today = new Tally(sharesOf(this.salariesADay));
    for (const run of others.filter((r) => accepted.has(nameOf(r))))
      today.add(run.opener, run.salaries);
    if (!today.add(opener, salaries))
      throw new Refused(
        429,
        "Your network has scheduled its share of salaries for today. Schedule this run tomorrow, or pay now.",
        DAY_SECONDS,
      );

    const affordable = Number(balance / SALARY_COST);
    const waitingSalaries = new Tally(sharesOf(affordable));
    const waitingRuns = new Tally(WAITING_RUNS);
    for (const run of others.filter((r) => upcoming.has(nameOf(r)))) {
      waitingSalaries.add(run.opener, run.salaries);
      waitingRuns.add(run.opener, 1);
    }
    if (!waitingSalaries.add(opener, salaries) || !waitingRuns.add(opener, 1))
      throw new Refused(
        429,
        "Your network has too many scheduled salaries waiting for their payday. Schedule this run after the next one is paid, or pay now.",
        DAY_SECONDS,
      );

    const { company, everyone, waiting } = this.store.load(payroll, now);
    if (company + salaries > COMPANY_SALARIES_A_DAY)
      throw new Refused(
        429,
        `A company can schedule up to ${COMPANY_SALARIES_A_DAY} salaries a day. Schedule this run tomorrow, or pay now.`,
        DAY_SECONDS,
      );
    if (everyone + salaries > this.salariesADay || waiting + salaries > affordable)
      throw new Refused(
        429,
        "The payment scheduler cannot take more salaries today. Schedule this run tomorrow, or pay now.",
        DAY_SECONDS,
      );
  }

  /** Stores `run` and counts its `salaries` for `opener`. */
  take(opener: Opener, run: ScheduledRun, salaries: number): void {
    const now = nowSeconds();
    this.store.save(run, now);
    this.taken.push({ opener, payroll: run.payroll, runId: run.runId, salaries, at: now });
  }
}
