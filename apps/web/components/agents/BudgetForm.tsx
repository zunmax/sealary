"use client";

import { useState } from "react";
import { Key, UsersThree } from "@phosphor-icons/react/ssr";
import { MAX_BUDGET_PAYEES, type BudgetSlot } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { DateField } from "@/components/ui/DateField";
import { ListFrame } from "@/components/ui/ListFrame";
import { Switch } from "@/components/ui/Switch";
import {
  MAX_BUDGET_LENGTH_DAYS,
  nextSlot,
  returnAgentFees,
  setAgentBudget,
} from "@/lib/agent-budget";
import { addDays, clampDay, localDay } from "@/lib/calendar";
import { formatStroops, parseUsdc, plainStroops, wholeCents } from "@/lib/format";
import { useReadyCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import type { BudgetView } from "@/lib/stellar/use-agent-budget";
import type { useAction } from "@/lib/stellar/use-action";
import styles from "./Budget.module.css";

const ROW = 52;
const FIRST_LENGTH_DAYS = 30;

type BudgetFormProps = {
  /** The budget to replace, or the last one; `null` before the first. */
  view: BudgetView | null;
  action: ReturnType<typeof useAction>;
  /** Leaves a change of the budget in force; missing when there is none. */
  onCancel?: () => void;
  onSet: () => void;
};

/** Chooses how much an agent can pay, whom and until when. */
export function BudgetForm({ view, action, onCancel, onSet }: BudgetFormProps) {
  const session = useReadySession();
  const company = useReadyCompany();
  const { roster, person } = company;
  const budget = view?.budget ?? null;
  const today = localDay(new Date());
  const lastDay = addDays(today, MAX_BUDGET_LENGTH_DAYS);
  const left = budget?.left ?? 0n;
  /** Kept as the form was filled with it, since the agent can pay while the form is open. */
  const [replaces] = useState(left);
  const [amountText, setAmountText] = useState(budget ? plainStroops(left) : "");
  /** `null` until the employer types a limit; then the highest salary among the chosen people is suggested. */
  const [typedLimit, setTypedLimit] = useState(
    budget && (budget.personLimit === null ? "" : plainStroops(budget.personLimit)),
  );
  const [until, setUntil] = useState(() =>
    budget
      ? clampDay(localDay(new Date(budget.expiresAt * 1000)), today, lastDay)
      : addDays(today, FIRST_LENGTH_DAYS),
  );
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => {
    const paid = new Set(budget?.people.map(({ address }) => address));
    return new Set(roster.filter((id) => paid.has(person(id).account ?? "")));
  });
  /** The number of the key to replace. When setting a budget fails after the contract of the new key was created, `view` shows
  the new one, and the next try goes on with it instead of creating another. */
  const [replacedKey, setReplacedKey] = useState<number | null>(null);
  const isNewKey = view !== null && replacedKey === view.slot.number;
  /** XLM that is still in the agent's wallet after its budget ended. */
  const unreturned = view && !budget ? wholeCents(view.fees) : 0n;
  const [isReturning, setIsReturning] = useState(false);

  /** A budget pays Sealary accounts directly, and the company knows only those that employees told it. */
  const canBePaid = (id: string) => person(id).account !== null;
  const ready = roster.filter(canBePaid);
  const picked = ready.filter((id) => chosen.has(id));
  const isEveryoneChosen = ready.length > 0 && picked.length === ready.length;

  const amount = parseUsdc(amountText);
  const available = (session.state?.spendable.v ?? 0n) + left;
  const highestSalary = picked.reduce((highest, id) => {
    const { salary } = person(id);
    return salary > highest ? salary : highest;
  }, 0n);
  const limitText = typedLimit ?? (highestSalary > 0n ? plainStroops(highestSalary) : "");
  const personLimit = parseUsdc(limitText);

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };

  let problem: string | null = null;
  if (roster.length === 0)
    problem =
      "Add employees on the Employees page first. An agent can only pay people on your payroll.";
  else if (left !== replaces && !action.isBusy)
    problem = `The agent paid someone just now and has ${formatStroops(left)} cUSDC left. Select Cancel and change the budget again.`;
  else if (amount === null || amount === 0n) problem = "Enter how much the agent can pay in total.";
  else if (!session.state) problem = "Reading your private balance.";
  else if (amount > available)
    problem = `You have ${formatStroops(available)} cUSDC for a budget. Convert more USDC on the Wallet page.`;
  else if (picked.length === 0) problem = "Choose who the agent can pay.";
  else if (picked.length > MAX_BUDGET_PAYEES)
    problem = `A budget can list up to ${MAX_BUDGET_PAYEES} people.`;
  else if (personLimit === null && limitText.trim() !== "")
    problem = "Enter the most one person can get in a month, or leave it empty for no limit.";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (problem || amount === null) return;
    const slot: BudgetSlot = view && !isNewKey ? view.slot : nextSlot(session, view?.slot ?? null);
    void action
      .run((progress) =>
        setAgentBudget(
          { session, company },
          slot,
          { amount, personLimit, people: picked, lastDay: until, replaces },
          progress,
        ),
      )
      .then((isDone) => isDone && onSet());
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <p className={styles.lead}>
        {budget
          ? "This replaces the budget. From now on, the agent can pay this amount."
          : "The agent pays from this budget by itself, even while Sealary is closed. It cannot pay more than this, anyone else, or after the last day."}
      </p>
      <div className={styles.fields}>
        <label className="field">
          Amount in cUSDC
          <input
            className="input num"
            value={amountText}
            disabled={action.isBusy}
            onChange={(event) => setAmountText(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
          />
        </label>
        <label className="field">
          Most for one person a month
          <input
            className="input num"
            value={limitText}
            disabled={action.isBusy}
            onChange={(event) => setTypedLimit(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            placeholder="No limit"
          />
        </label>
        <DateField
          label="Last day"
          value={until}
          min={today}
          max={lastDay}
          disabled={action.isBusy}
          onChange={setUntil}
        />
      </div>
      <div className={styles.pickerHead}>
        <span>
          People it can pay <span className="num">{picked.length}</span>
        </span>
        <button
          type="button"
          className="btn btn-sm"
          disabled={action.isBusy || ready.length === 0}
          onClick={() => setChosen(new Set(isEveryoneChosen ? [] : ready))}
        >
          {isEveryoneChosen ? "Choose nobody" : "Choose everyone"}
        </button>
      </div>
      <ListFrame
        rows={4.5}
        rowHeight={ROW}
        count={roster.length}
        emptyIcon={UsersThree}
        emptyText="No employees on the payroll yet"
        label="People the agent can pay"
        className={styles.people}
      >
        {roster.map((id) => (
          <li key={id}>
            <label className={styles.person} data-off={!canBePaid(id) || undefined}>
              <input
                type="checkbox"
                checked={canBePaid(id) && chosen.has(id)}
                disabled={action.isBusy || !canBePaid(id)}
                onChange={() => toggle(id)}
              />
              <span>
                <b>{person(id).name}</b>
                <span>
                  {canBePaid(id)
                    ? person(id).role
                    : "Add their private address on the Employees page first"}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ListFrame>
      {view && unreturned > 0n && (
        <div className={styles.option}>
          <span>
            <b>XLM of the last agent</b>
            <span>
              The agent&apos;s wallet still holds {formatStroops(unreturned)} XLM. A new budget with
              the same key uses it. Return it to your gas before you make a new agent key.
            </span>
          </span>
          <ActionButton
            className="btn btn-sm"
            step={isReturning ? action.step : null}
            disabled={action.isBusy}
            onClick={() => {
              setIsReturning(true);
              void action
                .run((progress) => returnAgentFees({ session, company }, view.slot, progress))
                .finally(() => setIsReturning(false));
            }}
          >
            Return it
          </ActionButton>
        </div>
      )}
      {view && !budget && (
        <div className={styles.option}>
          <span>
            <b>Make a new agent key</b>
            <span>
              Turn this on if someone else may have the old key. You connect the agent again, and it
              no longer knows what it paid: monthly limits and references start anew.
            </span>
          </span>
          <Switch
            label="Make a new agent key"
            isOn={isNewKey}
            icon={Key}
            disabled={action.isBusy}
            onChange={(isOn) => setReplacedKey(isOn ? view.slot.number : null)}
          />
        </div>
      )}
      <p className={styles.small}>
        The agent, and the company behind its AI model, sees these people&apos;s names, roles and
        salaries. Anyone can see their addresses on Stellar, but not the amounts.
      </p>
      <div className={styles.foot}>
        <span className={styles.small}>{problem}</span>
        {onCancel && (
          <button type="button" className="btn" disabled={action.isBusy} onClick={onCancel}>
            Cancel
          </button>
        )}
        <ActionButton
          type="submit"
          className="btn btn-primary"
          step={isReturning ? null : action.step}
          disabled={problem !== null || isReturning}
        >
          {budget ? "Change budget" : "Set budget"}
        </ActionButton>
      </div>
    </form>
  );
}
