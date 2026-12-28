"use client";

import { useState } from "react";
import {
  CalendarBlank,
  CalendarCheck,
  CaretUpDown,
  Clock,
  Lightning,
} from "@phosphor-icons/react/ssr";
import { MAX_PAYEES, type Payment } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { DatePicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/ui/Icon";
import { addDays, formatDay, localDay } from "@/lib/calendar";
import { formatStroops, parseUsdc, plainStroops } from "@/lib/format";
import {
  MAX_PAYDAY_DAYS,
  feesFor,
  paidBeforeCancelling,
  paydayWindow,
  scheduleRun,
} from "@/lib/payroll-run";
import { useReadyCompany } from "@/lib/stellar/company";
import { KEEPER_URL } from "@/lib/stellar/config";
import { explain } from "@/lib/stellar/errors";
import { useReadySession } from "@/lib/stellar/session";
import type { useAction } from "@/lib/stellar/use-action";
import { RunCard } from "./RunCard";
import { RunPlan, type PlannedPerson } from "./RunPlan";
import styles from "./RunCard.module.css";

const count = (n: number) => (n === 1 ? "1 employee" : `${n} employees`);

type NextRunProps = {
  action: ReturnType<typeof useAction>;
  /** Cancelling the last run, which still updates the page once that run is closed. */
  cancelling: ReturnType<typeof useAction>;
  /** Pays the planned salaries now. */
  onPay(payments: Payment[]): void;
  isShowingAmounts: boolean;
  onShowAmounts(isShowing: boolean): void;
};

/** Plans the next run: who it pays, how much, and whether it pays now or on a payday; then starts it. */
export function NextRun({
  action,
  cancelling,
  onPay,
  isShowingAmounts,
  onShowAmounts,
}: NextRunProps) {
  const session = useReadySession();
  const { state } = session;
  const company = useReadyCompany();
  const [isScheduled, setIsScheduled] = useState(false);
  const today = localDay(new Date());
  const [payday, setPayday] = useState(() => addDays(today, 1));
  /** In the reader's time zone, as "HH:MM". */
  const [payTime, setPayTime] = useState("09:00");
  const [dateError, setDateError] = useState<string | null>(null);
  /** What the employer changed for this run only; everyone else gets their salary. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [leftOut, setLeftOut] = useState<Record<string, boolean>>({});

  const amountText = (person: string) => {
    const { salary } = company.person(person);
    return typed[person] ?? (salary > 0n ? plainStroops(salary) : "");
  };
  /** `null` until the history shows whom the last run paid before it was cancelled. */
  const paidBefore = paidBeforeCancelling(company.runs, session.activity);
  const isLeftOut = (person: string) => leftOut[person] ?? paidBefore?.has(person) ?? false;
  const included = company.roster.filter((person) => !isLeftOut(person));
  const amounts = new Map(included.map((person) => [person, parseUsdc(amountText(person)) ?? 0n]));
  const fees = feesFor(included.length);
  /** What the run takes from the private balance: the salaries and Sealary's fee for each. */
  const total = [...amounts.values()].reduce((sum, amount) => sum + amount, fees);
  const withoutAmount = [...amounts.values()].filter((amount) => amount === 0n).length;
  const spendable = state?.spendable.v ?? 0n;

  const people = company.roster.map((id): PlannedPerson => {
    const { name, role } = company.person(id);
    return { id, name, role, amount: amountText(id), isIncluded: !isLeftOut(id) };
  });

  const start = () => {
    action.clearError();
    cancelling.clearError();
    const payments = [...amounts].map(([employee, amount]) => ({ employee, amount }));
    if (!isScheduled) return onPay(payments);
    let window: ReturnType<typeof paydayWindow>;
    try {
      window = paydayWindow(payday, payTime);
    } catch (e) {
      return setDateError(explain(e));
    }
    void action.run(async (progress) => {
      await scheduleRun({ session, company }, window, payments, progress);
    });
  };

  const paidAlready = company.roster.filter((id) => paidBefore?.has(id) && isLeftOut(id)).length;
  const whyLeftOut =
    paidAlready > 0
      ? `Your cancelled run already paid ${count(paidAlready)}, so ${paidAlready === 1 ? "this person is" : "they are"} left out. `
      : "";
  let lead: string;
  let isReady = false;
  if (company.roster.length === 0)
    lead = "Add employees on the Employees page before starting a run.";
  else if (!paidBefore) lead = "Reading whom your cancelled run paid.";
  else if (included.length === 0) lead = `${whyLeftOut}Add at least one employee to this run.`;
  else if (included.length > MAX_PAYEES)
    lead = `A run can pay up to ${MAX_PAYEES} employees. Leave some out, and pay them in the next run.`;
  else if (withoutAmount > 0)
    lead = `Enter a valid amount for ${withoutAmount === 1 ? "the employee" : `the ${withoutAmount} employees`} without one, or leave them out of this run.`;
  else if (!state) lead = "Reading your private balance.";
  else if (total > spendable)
    lead = `This run needs ${formatStroops(total)} cUSDC with its fee, but ${formatStroops(spendable)} is spendable. Convert USDC to cUSDC on the Wallet page.`;
  else {
    isReady = true;
    lead = whyLeftOut;
    lead += isScheduled
      ? `Prepares the pay of ${count(included.length)} now, so keep this page open. It goes out by itself on the payday, and you can cancel it until two minutes before.`
      : `Pays ${count(included.length)} now. Keep this page open until everyone is paid.`;
    lead += ` The total includes Sealary's fee of ${formatStroops(fees)} cUSDC, which comes off the fee when you next convert USDC.`;
  }

  return (
    <RunCard
      title="Next run"
      stage="Plan"
      isShowingAmounts={isShowingAmounts}
      onShowAmounts={onShowAmounts}
      lead={lead}
      error={dateError ?? action.error ?? cancelling.error}
      dock={
        <div className={styles.dock}>
          {company.roster.length > 0 && KEEPER_URL && (
            <button
              type="button"
              className={styles.chip}
              aria-label={
                isScheduled
                  ? "On a payday. Select to pay now instead"
                  : "Pay now. Select to pay on a payday instead"
              }
              disabled={action.isBusy}
              onClick={() => {
                setIsScheduled(!isScheduled);
                setDateError(null);
              }}
            >
              <Icon icon={isScheduled ? CalendarCheck : Lightning} size={18} />
              <span key={String(isScheduled)} className="swap">
                {isScheduled ? "On a payday" : "Pay now"}
              </span>
              <span className={styles.caret}>
                <Icon icon={CaretUpDown} size={16} />
              </span>
            </button>
          )}
          {isScheduled && (
            <>
              <DatePicker
                className={styles.chip}
                label="Payday"
                value={payday}
                min={today}
                max={addDays(today, MAX_PAYDAY_DAYS)}
                disabled={action.isBusy}
                onChange={(day) => {
                  setPayday(day);
                  setDateError(null);
                }}
              >
                <Icon icon={CalendarBlank} size={18} />
                <span className="num">{formatDay(payday)}</span>
              </DatePicker>
              <label className={styles.chip}>
                <Icon icon={Clock} size={18} />
                <span className="sr-only">Time</span>
                <input
                  className="num"
                  type="time"
                  value={payTime}
                  disabled={action.isBusy}
                  aria-invalid={!!dateError}
                  onChange={(event) => {
                    setPayTime(event.target.value);
                    setDateError(null);
                  }}
                />
              </label>
            </>
          )}
          <ActionButton
            className={`btn btn-primary ${styles.go}`}
            step={action.step ?? cancelling.step}
            disabled={!isReady || action.isBusy || cancelling.isBusy}
            onClick={start}
          >
            {`${isScheduled ? "Schedule" : "Pay"} ${formatStroops(total)} cUSDC`}
          </ActionButton>
        </div>
      }
    >
      <RunPlan
        people={people}
        isShowingAmounts={isShowingAmounts}
        disabled={action.isBusy}
        onAmount={(person, amount) => setTyped((current) => ({ ...current, [person]: amount }))}
        onInclude={(person, isIncluded) =>
          setLeftOut((current) => ({ ...current, [person]: !isIncluded }))
        }
      />
    </RunCard>
  );
}
