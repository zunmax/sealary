"use client";

import { useState } from "react";
import type { PayProgress } from "@sealary/sdk";
import { payNow, payRest, type Progress } from "@/lib/payroll-run";
import { useReadyCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import { useCardFlights } from "@/lib/use-card-flights";
import { NextRun } from "./NextRun";
import { OpenRun } from "./OpenRun";
import { PayingRun } from "./PayingRun";

type OnPaid = (paid: PayProgress) => void;

/** How a run stands after an error; `unknown` while Stellar does not answer. */
type Outcome = "paid" | "unpaid" | "unknown";

const CHECKING = "Checking who is paid";

const allPaid = (paying: PayProgress): PayProgress => {
  const { length } = paying.payments;
  return { ...paying, from: length, to: length };
};

type CurrentRunProps = {
  /** The run that this page is paying or has just paid. */
  paying: PayProgress | null;
  onPaying(next: PayProgress | null): void;
};

/** The run being paid, an open run that waits for its payday or was interrupted, or the plan of the next one. Their actions
live here, so an error still shows after one becomes the other. */
export function CurrentRun({ paying, onPaying }: CurrentRunProps) {
  const session = useReadySession();
  const company = useReadyCompany();
  const app = { session, company };
  const [isShowingAmounts, setIsShowingAmounts] = useState(false);
  const action = useAction(company.refresh);
  const cancelling = useAction(company.refresh);
  const [boardRef, captureCards] = useCardFlights(paying);
  const shared = { action, isShowingAmounts, onShowAmounts: setIsShowingAmounts };

  const pay = async (start: (progress: Progress, onPaid: OnPaid) => Promise<unknown>) => {
    cancelling.clearError();
    const shown: PayProgress[] = [];
    const show: OnPaid = (next) => {
      captureCards();
      shown.push(next);
      onPaying(next);
    };
    let outcome = "unpaid" as Outcome;
    const isPaid = await action.run(async (progress) => {
      try {
        await start(progress, show);
      } catch (e) {
        const last = shown.at(-1);
        if (!last) throw e;
        progress(CHECKING);
        outcome = await outcomeOf(last);
        if (outcome !== "paid") throw e;
        show(allPaid(last));
      }
    });
    /** The last payment can land although its answer got lost. While that is not known, a new plan could pay everyone twice.
    Otherwise the run as it now stands on the chain shows instead, with what is left to pay. */
    if (!isPaid && outcome !== "unknown") onPaying(null);
  };

  const outcomeOf = async ({ runId }: PayProgress): Promise<Outcome> => {
    const run = await company.payroll.run(runId).catch(() => null);
    if (!run) return "unknown";
    return run.isClosed && run.paid === run.payeeCount ? "paid" : "unpaid";
  };

  const check = async (last: PayProgress) => {
    let outcome = "unknown" as Outcome;
    await action.run(async (progress) => {
      progress(CHECKING);
      outcome = await outcomeOf(last);
      if (outcome === "unknown")
        throw new Error(
          "Stellar did not answer, so it is still not known who is paid. Check your connection, then check again.",
        );
      if (outcome === "unpaid") return;
      captureCards();
      onPaying(allPaid(last));
    });
    if (outcome === "unpaid") onPaying(null);
  };

  if (paying)
    return (
      <PayingRun
        paying={paying}
        boardRef={boardRef}
        onCheck={() => void check(paying)}
        onNext={() => {
          action.clearError();
          onPaying(null);
        }}
        {...shared}
      />
    );
  if (company.openRun) {
    const { id } = company.openRun;
    return (
      <OpenRun
        run={company.openRun}
        cancelling={cancelling}
        onPay={() => pay((progress, onPaid) => payRest(app, id, progress, onPaid))}
        {...shared}
      />
    );
  }
  return (
    <NextRun
      cancelling={cancelling}
      onPay={(payments) => pay((progress, onPaid) => payNow(app, payments, progress, onPaid))}
      {...shared}
    />
  );
}
