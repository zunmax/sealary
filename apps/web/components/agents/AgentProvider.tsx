"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import {
  isAgentTool,
  parseToolInput,
  type AgentActionName,
  type AgentToolInput,
  type Connection,
} from "@sealary/sdk";
import { readiness } from "@/components/session/readiness";
import { rememberPayments } from "@/lib/agent/agent-payments";
import {
  READ_FAILED,
  hasFailedRead,
  needAccount,
  needChanges,
  type UnlockedApp,
} from "@/lib/agent/app";
import { ChangeQueue, NotApprovedError } from "@/lib/agent/change-queue";
import { answerAgents, type LinkState } from "@/lib/agent/connection";
import { FailedRequests } from "@/lib/agent/failed-requests";
import { planFor } from "@/lib/agent/plans";
import { hidePrivate } from "@/lib/agent/privacy";
import { isAccountRead, isUnlockedRead, readAccount, readUnlocked } from "@/lib/agent/reads";
import { agentService } from "@/lib/agent/service";
import { useAgentSettings, type AgentSettings } from "@/lib/agent/use-agent-settings";
import { DROPPED, useApprovals } from "@/lib/agent/use-approvals";
import { warnOnLeave } from "@/lib/leave-warning";
import { sideOf } from "@/lib/nav";
import type { Progress } from "@/lib/payroll-run";
import { useCompany } from "@/lib/stellar/company";
import { MCP_URL } from "@/lib/stellar/config";
import { explain } from "@/lib/stellar/errors";
import { isUnlocked, useSession } from "@/lib/stellar/session";
import { readSalaries } from "@/lib/stellar/use-salaries";

/** With `loading`, only the dialog waits for its code; without it, the whole page would be hidden until then. */
const ApprovalDialog = dynamic(
  () => import("./ApprovalDialog").then(({ ApprovalDialog }) => ApprovalDialog),
  { loading: () => null },
);

/** A tool an agent calls. `signal` aborts when the agent can no longer learn how it ended. */
type ToolCall = {
  name: string;
  args: unknown;
  client: string;
  signal: AbortSignal;
  progress: Progress;
};

type Agent = {
  settings: AgentSettings;
  /** How the connection to the agents is doing while it is on. */
  link: LinkState;
};

const AgentContext = createContext<Agent | null>(null);

/** The account as it was last rendered; throws when the wallet was locked or disconnected since. */
function lastRendered(app: React.RefObject<UnlockedApp | null>): UnlockedApp {
  if (!app.current) throw new Error(DROPPED);
  return app.current;
}

/** An error whose message is already in plain words. */
class PlainError extends Error {}

const plainText = (e: unknown): string => (e instanceof PlainError ? e.message : explain(e));

const SWITCHED =
  "The user turned off Show names and amounts, or locked the account, while this was read. Call it again.";

/** Runs the tools that Claude and Codex call through the MCP service in this tab, with the keys it holds. Reads answer at
once. Changes run one at a time, each after its own approval. */
export function AgentProvider({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const company = useCompany();
  const side = sideOf(usePathname());
  const { secrets } = session;
  const settings = useAgentSettings(secrets);
  const { canSeeDetails, connection, isReadOnly } = settings;
  const approvals = useApprovals();
  const { ask, progress: showStep, finish } = approvals;

  /** `null` while locked. */
  const app = useRef<UnlockedApp | null>(null);
  const [turn, setTurn] = useState(0);
  const lastTurn = useRef(0);
  const committed = useRef<{ turn: number; resolve: () => void }[]>([]);
  const changes = useRef(new ChangeQueue());
  const failedRequests = useRef(new FailedRequests());

  /** Resolves once React has rendered every state update made so far, so `app` holds what was just read. */
  const commit = useCallback(
    () =>
      new Promise<void>((resolve) => {
        const next = ++lastTurn.current;
        committed.current.push({ turn: next, resolve });
        setTurn(next);
      }),
    [],
  );

  useEffect(() => {
    app.current = isUnlocked(session)
      ? {
          session,
          company,
          side,
          isReadOnly,
          canSeeDetails,
          salaries: () => readSalaries(session.history, session.secrets),
        }
      : null;
  });

  useEffect(() => {
    const due = committed.current.filter((waiting) => waiting.turn <= turn);
    committed.current = committed.current.filter((waiting) => waiting.turn > turn);
    for (const { resolve } of due) resolve();
  }, [turn]);

  /** The account as the chain has it now. */
  const readApp = useCallback(async (): Promise<UnlockedApp> => {
    await lastRendered(app).company.refresh();
    await commit();
    return lastRendered(app);
  }, [commit]);

  const run = useCallback(
    async ({ name, args, client, signal, progress }: ToolCall): Promise<unknown> => {
      let seen = lastRendered(app);
      const { secrets: caller } = seen.session;
      /** Both must allow details: the account as the tool read it, and the switch as it is when the answer leaves. */
      const visible = <T,>(value: T): T =>
        seen.canSeeDetails && app.current?.canSeeDetails ? value : hidePrivate(value, seen);
      /** What was read while details were shown also holds names that `hidePrivate` does not know. */
      const answer = <T,>(value: T): T => {
        if (seen.canSeeDetails && !app.current?.canSeeDetails) throw new Error(SWITCHED);
        return visible(value);
      };
      const step: Progress = (text) => progress(visible(text));

      const read = async (): Promise<UnlockedApp> => {
        seen = await readApp();
        if (signal.aborted || seen.session.secrets !== caller) throw new Error(DROPPED);
        if (hasFailedRead(seen) && name !== "get_status")
          throw new Error(`The account could not be read, so nothing was done. ${READ_FAILED}`);
        return seen;
      };

      const change = async <Name extends AgentActionName>(
        tool: Name,
        input: AgentToolInput<Name>,
      ) => {
        step("Checking");
        const account = needAccount(await read());
        /** The owner may have turned changes off while this one waited for its turn. */
        needChanges(account);
        const plan = await failedRequests.current.limit(account.canSeeDetails, () =>
          planFor(rememberPayments(account, tool), tool, input),
        );
        step("Waiting for the user to approve it in Sealary");
        await ask(plan, client, signal);
        changes.current.approved();
        failedRequests.current.reset();
        try {
          const result = await warnOnLeave(
            plan.run((text) => {
              step(text);
              showStep(text);
            }),
          );
          finish(null);
          return { done: true, ...result };
        } catch (e) {
          const reason = explain(e);
          finish(reason);
          throw new PlainError(
            `${reason} Some steps may already have finished. Call get_status before you try again.`,
          );
        } finally {
          /** What the change did shows on the page too; a read that fails is made up for by the next one. */
          await app.current?.company.refresh().catch(() => undefined);
        }
      };

      try {
        if (!isAgentTool(name)) throw new Error("There is no tool with this name.");
        if (isUnlockedRead(name)) {
          const input = parseToolInput(name, args);
          step("Reading");
          return answer(await readUnlocked(await read(), name, input));
        }
        if (isAccountRead(name)) {
          const input = parseToolInput(name, args);
          step("Reading");
          return answer(await readAccount(needAccount(await read()), name, input));
        }
        needChanges(seen);
        const input = parseToolInput(name, args);
        step("Waiting for the action before this one");
        const request = JSON.stringify([caller.address, name, input]);
        return await changes.current.run(request, async () => {
          /** A repeated request gets this outcome too, and may not have read the names that have to be hidden in it. */
          try {
            return visible(await change(name, input));
          } catch (e) {
            throw e instanceof NotApprovedError ? e : new PlainError(visible(plainText(e)));
          }
        });
      } catch (e) {
        throw new Error(visible(plainText(e)));
      }
    },
    [ask, finish, readApp, showStep],
  );

  const [answered, setAnswered] = useState<{ for: Connection; state: LinkState } | null>(null);
  const isReady = readiness(session, side) === "ready";

  useEffect(() => {
    if (!MCP_URL || !isReady || !connection) return;
    const stop = new AbortController();
    void answerAgents(agentService(MCP_URL, connection), stop.signal, {
      onState: (state) => !stop.signal.aborted && setAnswered({ for: connection, state }),
      onCall: ({ tool, args, client }, report, signal) => {
        void run({
          name: tool,
          args,
          client,
          signal,
          progress: (step) => void report({ step }),
        }).then(
          (result) => report({ result }),
          (e: Error) => report({ error: e.message }),
        );
      },
    });
    return () => stop.abort();
  }, [connection, isReady, run]);

  const link = answered && answered.for === connection ? answered.state : "connecting";

  return (
    <AgentContext value={{ settings, link }}>
      {children}
      {approvals.approval && <ApprovalDialog approvals={approvals} />}
    </AgentContext>
  );
}

export function useAgent(): Agent {
  const agent = useContext(AgentContext);
  if (!agent) throw new Error("useAgent must be used inside AgentProvider.");
  return agent;
}
