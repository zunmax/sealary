"use client";

import { useState } from "react";
import { Coins } from "@phosphor-icons/react/ssr";
import type { Salary } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { ListFrame } from "@/components/ui/ListFrame";
import { addressLabel, formatDateTime, formatStroops } from "@/lib/format";
import { MAX_ADDED_AT_ONCE, suggestedSalaries, totalOf } from "@/lib/salary-view";
import { useCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import type { useAction } from "@/lib/stellar/use-action";
import type { Salaries } from "@/lib/stellar/use-salaries";
import { addSalaries } from "@/lib/wallet-actions";
import styles from "./AddSalariesForm.module.css";

const ROW = 60;

type AddSalariesFormProps = {
  salaries: Salaries;
  action: ReturnType<typeof useAction>;
  /** True while another action moves the same balances. */
  isBlocked: boolean;
};

/** Lets an employee with several waiting salaries choose which ones to add. */
export function AddSalariesForm({ salaries, action, isBlocked }: AddSalariesFormProps) {
  const session = useReadySession();
  const { names } = useCompany();
  const { waiting } = salaries;
  /** `null` until the person changes what is suggested. */
  const [chosenIds, setChosenIds] = useState<string[] | null>(null);
  const suggested = suggestedSalaries(salaries.salaries ?? [], waiting);
  const chosen = chosenIds ? waiting.filter(({ id }) => chosenIds.includes(id)) : suggested;
  const isFull = chosen.length >= MAX_ADDED_AT_ONCE;

  const toggle = ({ id }: Salary) => {
    const ids = chosen.map((salary) => salary.id);
    setChosenIds(ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    await action.run((progress) => addSalaries(session, chosen, "relayer", progress));
    setChosenIds(null);
  };

  return (
    <div className="card">
      <div className="card-strip">Add salaries</div>
      <form className={`card-well ${styles.form}`} onSubmit={(e) => void submit(e)} noValidate>
        <ListFrame
          rows={4.5}
          rowHeight={ROW}
          count={waiting.length}
          emptyIcon={Coins}
          emptyText="No salary is waiting"
          label="Waiting salaries"
          className={styles.list}
        >
          {waiting.map((salary) => {
            const isChosen = chosen.includes(salary);
            const isOff = action.isBusy || (isFull && !isChosen);
            return (
              <li key={salary.id}>
                <label className={styles.salary} data-off={isOff || undefined}>
                  <input
                    type="checkbox"
                    checked={isChosen}
                    disabled={isOff}
                    onChange={() => toggle(salary)}
                  />
                  <span title={salary.company}>
                    <b>From {addressLabel(salary.company, names)}</b>
                    <span>{formatDateTime(salary.paidAt)}</span>
                  </span>
                  <span className={`num ${styles.amount}`}>
                    {formatStroops(salary.amount)} cUSDC
                  </span>
                </label>
              </li>
            );
          })}
        </ListFrame>
        <p className={styles.help}>
          Everyone can see how many salaries an account adds in a row, so you can add up to{" "}
          {MAX_ADDED_AT_ONCE} at a time. Leave out any from a company you do not know, because
          someone could send them to find your account.
        </p>
        <ActionButton
          type="submit"
          className="btn btn-primary"
          step={action.step}
          isDone={action.isDone}
          doneText="Added"
          disabled={isBlocked || chosen.length === 0}
        >
          {chosen.length === 0 ? "Choose a salary" : `Add ${formatStroops(totalOf(chosen))} cUSDC`}
        </ActionButton>
      </form>
    </div>
  );
}
