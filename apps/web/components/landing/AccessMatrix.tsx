"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, Buildings, Check, ShieldCheck, User, X } from "@phosphor-icons/react/ssr";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Icon } from "@/components/ui/Icon";
import styles from "./AccessMatrix.module.css";

const ROLES: { name: string; task: string; icon: PhosphorIcon }[] = [
  { name: "Company", task: "Runs payroll", icon: Buildings },
  { name: "Employee", task: "Gets paid privately", icon: User },
  { name: "Accountant", task: "Keeps the books", icon: BookOpen },
  { name: "Verifier", task: "Checks one payment", icon: ShieldCheck },
];

/** Each row is something a person might do, and which of the four roles above can do it, in the same order. */
const ROWS: { label: string; allowed: [boolean, boolean, boolean, boolean] }[] = [
  { label: "Pay the team", allowed: [true, false, false, false] },
  { label: "Read every salary", allowed: [true, false, true, false] },
  { label: "Receive and spend pay", allowed: [false, true, false, false] },
  {
    label: "See an employee's private balance without their permission",
    allowed: [false, true, false, false],
  },
  { label: "Check a payment proof", allowed: [true, true, true, true] },
  { label: "Move money for the company", allowed: [true, false, false, false] },
];

/** What each role can and cannot do, as a table. Hovering a column highlights it, and the marks pop in once the table
scrolls into view. On narrow screens a switch above the table shows one role's column at a time. */
export function AccessMatrix() {
  const ref = useRef<HTMLDivElement>(null);
  const [role, setRole] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        el.dataset.shown = "yes";
        observer.disconnect();
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /** Columns are numbered 1 to 4 in the markup, so CSS can match a hovered column with `:has()`. */
  const col = (i: number) => ({ "data-col": i + 1, "data-picked": i === role || undefined });

  return (
    <div ref={ref} className={styles.matrix} data-shown="no">
      <div className={styles.switch} role="group" aria-label="Show one role">
        {ROLES.map((r, i) => (
          <button key={r.name} type="button" aria-pressed={i === role} onClick={() => setRole(i)}>
            {r.name}
          </button>
        ))}
      </div>

      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">What they can do</th>
            {ROLES.map((r, i) => (
              <th key={r.name} scope="col" {...col(i)}>
                <span className={styles.roleIcon}>
                  <Icon icon={r.icon} size={18} />
                </span>
                {r.name}
                <small>{r.task}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row, r) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              {row.allowed.map((isAllowed, i) => (
                <td key={ROLES[i]?.name} {...col(i)}>
                  <span
                    className={styles.mark}
                    data-yes={isAllowed || undefined}
                    style={{ "--d": r * ROLES.length + i } as React.CSSProperties}
                  >
                    <Icon icon={isAllowed ? Check : X} size={14} />
                  </span>
                  <span className="sr-only">{isAllowed ? "Yes" : "No"}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
