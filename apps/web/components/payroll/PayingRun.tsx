"use client";

import { SALARIES_PER_TRANSACTION, type PayProgress } from "@sealary/sdk";
import { formatStroops, shortAddress } from "@/lib/format";
import { useCompany } from "@/lib/stellar/company";
import type { useAction } from "@/lib/stellar/use-action";
import { MainButton } from "./MainButton";
import { RunBoard, type Payee } from "./RunBoard";
import { RunCard } from "./RunCard";

type PayingRunProps = {
  paying: PayProgress;
  action: ReturnType<typeof useAction>;
  boardRef: React.Ref<HTMLDivElement>;
  /** Leaves the run once everyone is paid. */
  onNext(): void;
  isShowingAmounts: boolean;
  onShowAmounts(isShowing: boolean): void;
};

/** The run that this page is paying, and the same run once everyone in it is paid. */
export function PayingRun({
  paying: { runId, payments, from, to },
  action,
  boardRef,
  onNext,
  isShowingAmounts,
  onShowAmounts,
}: PayingRunProps) {
  const company = useCompany();
  const isPaid = from === payments.length;
  const cards = payments.map(({ employee, amount }, i): Payee => {
    const info = company.people[employee];
    return {
      address: employee,
      name: info?.name ?? shortAddress(employee),
      note: info?.role ?? "No longer on the payroll",
      amount: isShowingAmounts ? formatStroops(amount) : "••••••",
      status: i < from ? "paid" : i < to ? "paying" : "waiting",
    };
  });

  return (
    <RunCard
      title={`Run ${runId + 1}`}
      stage={isPaid ? "Paid" : "Pay"}
      isShowingAmounts={isShowingAmounts}
      onShowAmounts={onShowAmounts}
      lead={
        isPaid
          ? "Everyone in this run is paid."
          : `Keep this page open until everyone is paid. Up to ${SALARIES_PER_TRANSACTION} salaries go out together, with one proof made in this browser.`
      }
      buttons={
        <MainButton step={action.step} onClick={onNext}>
          Plan the next run
        </MainButton>
      }
      error={action.error}
    >
      <RunBoard payees={cards} isSending={!isPaid} boardRef={boardRef} />
    </RunCard>
  );
}
