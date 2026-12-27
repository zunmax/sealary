"use client";

import { useState } from "react";
import { Plus, UserMinus, UsersThree, X } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { ListFrame } from "@/components/ui/ListFrame";
import { CARD_PITCH } from "./RunBoard";
import styles from "./RunBoard.module.css";

export type PlannedPerson = {
  id: string;
  name: string;
  role: string;
  /** What this run pays them, as typed. */
  amount: string;
  isIncluded: boolean;
};

type RunPlanProps = {
  people: PlannedPerson[];
  isShowingAmounts: boolean;
  disabled: boolean;
  onAmount(id: string, amount: string): void;
  onInclude(id: string, isIncluded: boolean): void;
};

const columns = [
  { isIncluded: true, label: "In this run", icon: UsersThree, emptyText: "Nobody in this run yet" },
  { isIncluded: false, label: "Left out", icon: UserMinus, emptyText: "Nobody left out" },
] as const;

/** Who the next run pays, and how much. Both change for this run only. */
export function RunPlan({ people, isShowingAmounts, disabled, onAmount, onInclude }: RunPlanProps) {
  /** Which column a narrow screen shows: the people in the run, or those left out. */
  const [isShowingIncluded, setIsShowingIncluded] = useState(true);
  const inColumn = (isIncluded: boolean) =>
    people.filter((person) => person.isIncluded === isIncluded);

  return (
    <div className={styles.board}>
      <div className={`tabs ${styles.switch}`} role="group" aria-label="Column">
        {columns.map(({ isIncluded, label }) => (
          <button
            key={label}
            type="button"
            aria-pressed={isIncluded === isShowingIncluded}
            onClick={() => setIsShowingIncluded(isIncluded)}
          >
            {label} <span className="num">{inColumn(isIncluded).length}</span>
          </button>
        ))}
      </div>
      <div className={styles.columns} data-plan="">
        {columns.map((column) => {
          const cards = inColumn(column.isIncluded);
          return (
            <section
              key={column.label}
              className={styles.column}
              data-shown={column.isIncluded === isShowingIncluded || undefined}
              aria-label={column.label}
            >
              <h3 className={styles.heading}>
                {column.label}
                <span className="num">{cards.length}</span>
              </h3>
              <ListFrame
                rows={4.5}
                rowHeight={CARD_PITCH}
                count={cards.length}
                emptyIcon={column.icon}
                emptyText={
                  people.length === 0 && column.isIncluded
                    ? "No employees on the payroll yet"
                    : column.emptyText
                }
                label={column.label}
                isStretched
                className={styles.cards}
              >
                {cards.map((person) => (
                  <li key={person.id} className={`${styles.card} ${styles.planned}`}>
                    <b>{person.name}</b>
                    <span className={styles.note}>
                      <span>{person.role}</span>
                    </span>
                    {person.isIncluded &&
                      (isShowingAmounts ? (
                        <input
                          className={`num ${styles.pay}`}
                          value={person.amount}
                          disabled={disabled}
                          onChange={(event) => onAmount(person.id, event.target.value)}
                          inputMode="decimal"
                          autoComplete="off"
                          aria-label={`What this run pays ${person.name}, in cUSDC`}
                        />
                      ) : (
                        <span className={`num ${styles.amount}`}>••••••</span>
                      ))}
                    <button
                      type="button"
                      className={`btn btn-quiet btn-icon btn-sm ${styles.move}`}
                      disabled={disabled}
                      aria-label={
                        person.isIncluded
                          ? `Leave ${person.name} out of this run`
                          : `Add ${person.name} to this run`
                      }
                      title={person.isIncluded ? "Leave out" : "Add to this run"}
                      onClick={() => onInclude(person.id, !person.isIncluded)}
                    >
                      <Icon icon={person.isIncluded ? X : Plus} size={16} />
                    </button>
                  </li>
                ))}
              </ListFrame>
            </section>
          );
        })}
      </div>
    </div>
  );
}
