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
    const isPaid = await action.run(async (progress) => {
      await start(progress, show);
    });
    if (isPaid) return;
    const last = shown.at(-1);
    /** The last payment can land although its answer got lost. Planning a new run then would pay everyone twice. */
    if (last && (await isPaidInFull(last))) {
      action.clearError();
      return show(allPaid(last));
    }
    /** The run as it now stands on the chain shows instead, with what is left to pay. */
    onPaying(null);
  };

  const isPaidInFull = async ({ runId }: PayProgress): Promise<boolean> => {
    const run = await company.payroll.run(runId).catch(() => null);
    return run !== null && run.isClosed && run.paid === run.payeeCount;
  };

  if (paying)
    return (
      <PayingRun
        paying={paying}
        boardRef={boardRef}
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
