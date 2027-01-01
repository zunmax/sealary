"use client";

import { useEffect, useState } from "react";
import { ActionButton } from "@/components/ui/ActionButton";
import { nowSeconds } from "@/lib/calendar";
import { formatDateTime, formatStroops, shortAddress } from "@/lib/format";
import { cancelRun, isSchedulerPaying, isWithScheduler, paymentsCost } from "@/lib/payroll-run";
import { useReadyCompany, type UnpaidRun } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import type { useAction } from "@/lib/stellar/use-action";
import { useIsPayingRun } from "@/lib/use-paying-run";
import { MainButton } from "./MainButton";
import { RunBoard, type Payee } from "./RunBoard";
import { RunCard } from "./RunCard";

const POLL_MS = 15_000;

type OpenRunProps = {
  run: UnpaidRun;
  action: ReturnType<typeof useAction>;
  /** Cancelling has its own action, so its progress shows on the Cancel run button, even beside the Pay button. */
  cancelling: ReturnType<typeof useAction>;
  /** Pays everyone the run still owes. */
  onPay(): void;
  isShowingAmounts: boolean;
  onShowAmounts(isShowing: boolean): void;
};

/** A run that is not paid yet: it waits for its payday, or one of its payments failed. */
export function OpenRun({
  run,
  action,
  cancelling,
  onPay,
  isShowingAmounts,
  onShowAmounts,
}: OpenRunProps) {
  const session = useReadySession();
  const company = useReadyCompany();
  const { refresh, openPayees } = company;
  const [now, setNow] = useState(nowSeconds);
  const isBusy = action.isBusy || cancelling.isBusy;
  /** An agent pays the run in this tab, or this page did before the reader left it and came back. */
  const isPaidElsewhere = useIsPayingRun() && !isBusy;
  const unpaid = openPayees.filter(({ isPaid }) => !isPaid);
  const left = company.escrow ?? 0n;
  const due = paymentsCost(unpaid);
  const isOnSchedule = isWithScheduler(run, now);
  /** Nobody pays the run by itself, and before its payday the contract lets nobody pay it here either. */
  const isMissing = run.isScheduled && run.isHeld === false && now < run.opensAt;
  /** The scheduler pays from elsewhere, so its payments only show by reading the chain again. */
  const isWatching = isOnSchedule && now >= run.opensAt && !isBusy;
  const isOver = now > run.closesAt;
  const canPay = !isOnSchedule && !isMissing && !isOver && left >= due;

  useEffect(() => {
    const id = setInterval(() => {
      setNow(nowSeconds());
      if (isWatching && document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [isWatching, refresh]);

  const cancel = () => {
    action.clearError();
    void cancelling.run((progress) => cancelRun({ session, company }, run, progress));
  };

  const back = `${formatStroops(left)} cUSDC`;
  let lead: string;
  if (isPaidElsewhere)
    lead =
      "Sealary is working on this run in this tab. Keep the tab open. The payments show here as Stellar confirms them.";
  else if (isMissing)
    lead = action.isBusy
      ? "The run is open, and its payments are on their way to the scheduler. Keep this page open."
      : `The payment scheduler does not have this run, so nobody is paid on ${formatDateTime(run.opensAt)}. Cancel the run to get ${back} back and schedule it again, or pay it here after that time.`;
  else if (isOnSchedule && run.isHeld === null)
    lead = `This run is due on ${formatDateTime(run.opensAt)}. The payment scheduler does not answer right now, so this page cannot tell whether the payments go out by themselves. Look again later.`;
  else if (isOnSchedule)
    lead =
      now < run.opensAt
        ? `The payments go out by themselves on ${formatDateTime(run.opensAt)}, and you can close this page. Cancel the run to get ${back} back.`
        : "The scheduled payments are going out now. They show here as Stellar confirms them.";
  else if (isOver)
    lead = `This run ended on ${formatDateTime(run.closesAt)} and can no longer pay anyone. Cancel it to get ${back} back, then pay the others in a new run.`;
  else if (left < due)
    lead = `This run has ${back} left, less than the ${formatStroops(due)} it still owes. Cancel it, then pay the others in a new run.`;
  else
    lead = `${openPayees.length - unpaid.length} of ${openPayees.length} employees are paid. Pay the rest here until ${formatDateTime(run.closesAt)}, or cancel the run to get ${back} back.`;

  const cards = openPayees.map(({ employee, amount, isPaid }): Payee => {
    const info = company.people[employee];
    return {
      address: employee,
      name: info?.name ?? shortAddress(employee),
      note: info?.role ?? "No longer on the payroll",
      amount: isShowingAmounts ? formatStroops(amount) : "••••••",
      status: isPaid ? "paid" : "waiting",
    };
  });

  return (
    <RunCard
      title={`Run ${run.id + 1}`}
      stage="Pay"
      isShowingAmounts={isShowingAmounts}
      onShowAmounts={onShowAmounts}
      lead={lead}
      buttons={
        <>
          <ActionButton
            className="btn"
            step={cancelling.step}
            disabled={isBusy || isPaidElsewhere || isSchedulerPaying(run, now)}
            onClick={cancel}
          >
            Cancel run
          </ActionButton>
          {(canPay || action.isBusy) && (
            <MainButton step={action.step} disabled={isBusy || isPaidElsewhere} onClick={onPay}>
              {`Pay ${unpaid.length} ${unpaid.length === 1 ? "employee" : "employees"}`}
            </MainButton>
          )}
        </>
      }
      error={action.error ?? cancelling.error}
    >
      <RunBoard payees={cards} isSending={false} />
    </RunCard>
  );
}
