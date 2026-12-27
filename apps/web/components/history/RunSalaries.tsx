"use client";

import { useState } from "react";
import type { HistoryEntry } from "@/lib/wallet-history";
import { RowAmount } from "./RowAmount";
import { RunPart } from "./RunPart";
import styles from "./RunBranch.module.css";

/** How many salaries show before the rest become one line. */
const SHOWN = 7;

/** The salaries of a payroll run: the first ones, and a button with the sum of the others that shows them. */
export function RunSalaries({ salaries }: { salaries: HistoryEntry[] }) {
  const [isAll, setIsAll] = useState(false);
  /** A button in place of a single salary would save no room. */
  const shown = isAll || salaries.length <= SHOWN + 1 ? salaries : salaries.slice(0, SHOWN);
  const rest = salaries.slice(shown.length);
  const [first] = rest;
  return (
    <>
      {shown.map((salary) => (
        <RunPart key={salary.id} {...salary} title={salary.person ?? salary.title} sign="" />
      ))}
      {first && (
        <li className={styles.part}>
          <button type="button" className={styles.more} onClick={() => setIsAll(true)}>
            {rest.length} more salaries
          </button>
          <RowAmount
            amount={rest.reduce((sum, { amount }) => sum + amount, 0n)}
            unit={first.unit}
            direction="out"
          />
        </li>
      )}
    </>
  );
}
