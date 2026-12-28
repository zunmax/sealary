import { randomUUID } from "node:crypto";
import type { AgentCall, AgentUpdate, SealedCall } from "@sealary/sdk";
import { CallRefused, PROBLEMS, type Outcome, type Settled } from "@sealary/agent/calls";
import { Tally, type Limits, type Opener } from "service-kit/tally";

/** The second, a `SealedCall`, is for a private connection, so its steps and results come back sealed too. */
type RelayedCall = AgentCall | SealedCall;

/** A Sealary tab that answers for a key. */
type Page = { opener: Opener; send(call: RelayedCall): void; close(): void };

type Call = {
  /** The connection key it came with; only a request with the same key can follow it. */
  key: string;
  /** Who opened the tab that answers it. */
  opener: Opener;
  step: string;
  /** The `Outcome` as JSON, which takes far less memory than the object. */
  outcome: string | null;
  endedAt: number;
  /** Requests waiting for the outcome. */
  waiting: Set<() => void>;
};

/** How long an outcome is kept for an agent that asks late. */
const KEEP_MS = 60 * 60_000;
const MAX_PAGES: Limits = { visitor: 50, site: 250, everyone: 5_000 };
const MAX_ENDED: Limits = { visitor: 50, site: 100, everyone: 1_000 };
const MAX_ENDED_LENGTH: Limits = { visitor: 4_000_000, site: 8_000_000, everyone: 64_000_000 };
const MAX_RUNNING_PER_KEY = 20;
/** Far above what a tab writes, sealed or not. */
const MAX_STEP_LENGTH = 4_000;

/** Passes each agent's calls to the Sealary tab that has the same connection key, and the outcomes back. It holds no
wallet keys and writes nothing to disk. */
export class Relay {
  private pages = new Map<string, Page>();
  private calls = new Map<string, Call>();

  /** Makes `page` the one that answers for `key`; an earlier tab is let go. Returns how to disconnect it, or `null` when
  too many tabs are connected. */
  connect(key: string, page: Page): (() => void) | null {
    const earlier = this.pages.get(key);
    const open = new Tally(MAX_PAGES);
    for (const other of this.pages.values()) if (other !== earlier) open.add(other.opener, 1);
    if (!open.add(page.opener, 1)) return null;
    this.pages.set(key, page);
    if (earlier) {
      earlier.close();
      this.endAll(key);
    }
    return () => {
      if (this.pages.get(key) !== page) return;
      this.pages.delete(key);
      this.endAll(key);
    };
  }

  hasPage(key: string): boolean {
    return this.pages.has(key);
  }

  /** Hands a call to the tab for `key` and returns its id. */
  start(key: string, call: Omit<AgentCall, "id"> | Omit<SealedCall, "id">): string {
    const page = this.pages.get(key);
    if (!page) throw new CallRefused("notConnected");
    const running = [...this.calls.values()].filter(
      (other) => other.key === key && !other.outcome,
    ).length;
    if (running >= MAX_RUNNING_PER_KEY) throw new CallRefused("tooMany");
    const id = randomUUID();
    this.calls.set(id, {
      key,
      opener: page.opener,
      step: "Starting",
      outcome: null,
      endedAt: 0,
      waiting: new Set(),
    });
    page.send({ id, ...call });
    return id;
  }

  /** Takes a tab's report about a call. One about a call it does not own, or that has ended, is ignored, and so is a step
  that is too long. */
  update(key: string, update: AgentUpdate): void {
    const call = this.calls.get(update.id);
    if (!call || call.key !== key || call.outcome) return;
    if (!("step" in update))
      this.end(
        update.id,
        call,
        "error" in update ? { error: update.error } : { result: update.result },
      );
    else if (update.step.length <= MAX_STEP_LENGTH) call.step = update.step;
  }

  /** Waits up to `waitMs` for a call to end. */
  async settle(key: string, id: string, waitMs: number): Promise<Settled> {
    const call = this.calls.get(id);
    if (!call || call.key !== key) throw new CallRefused("unknownAction");
    if (!call.outcome) {
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          call.waiting.delete(done);
          resolve();
        };
        const timer = setTimeout(done, waitMs);
        call.waiting.add(done);
      });
    }
    const outcome = call.outcome === null ? null : (JSON.parse(call.outcome) as Outcome);
    return { id, step: call.step, outcome };
  }

  private end(id: string, call: Call, outcome: Outcome): void {
    call.outcome = JSON.stringify(outcome);
    call.endedAt = Date.now();
    for (const done of call.waiting) done();
    this.makeRoom();
    setTimeout(() => this.calls.delete(id), KEEP_MS).unref();
  }

  private endAll(key: string): void {
    for (const [id, call] of this.calls)
      if (call.key === key && !call.outcome) this.end(id, call, { error: PROBLEMS.closed });
  }

  /** Forgets the oldest outcomes that go over the limits. */
  private makeRoom(): void {
    const newestFirst = [...this.calls]
      .filter(([, call]) => call.outcome !== null)
      .sort(([, a], [, b]) => b.endedAt - a.endedAt);
    const kept = new Tally(MAX_ENDED);
    const length = new Tally(MAX_ENDED_LENGTH);
    for (const [id, { opener, outcome }] of newestFirst)
      if (!kept.add(opener, 1) || !length.add(opener, outcome?.length ?? 0)) this.calls.delete(id);
  }
}
