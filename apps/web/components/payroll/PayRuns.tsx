"use client";

import { useState } from "react";
import { Receipt } from "@phosphor-icons/react/ssr";
import type { PayProgress, Run } from "@sealary/sdk";
import { CopyButton } from "@/components/ui/CopyButton";
import { ListFrame } from "@/components/ui/ListFrame";
import { runTotals } from "@/lib/activity-view";
import { formatDateTime, formatStroops, shortAddress } from "@/lib/format";
import { paymentsCost } from "@/lib/payroll-run";
import { useCompany } from "@/lib/stellar/company";
import { useSession } from "@/lib/stellar/session";
import { CurrentRun } from "./CurrentRun";
import styles from "./PayRuns.module.css";

const RUN_HEADINGS = [
  { label: "Run" },
  { label: "Date" },
  { label: "Employees paid" },
  { label: "Total in cUSDC", isEnd: true },
];

/** What `paying` still has to pay, with Sealary's fee for each salary. */
const leftToPay = ({ payments, from }: PayProgress): bigint => paymentsCost(payments.slice(from));

/** The run in progress or the plan of the next one, its details, and the runs that are over. */
export function PayRuns() {
  const { activity } = useSession();
  const company = useCompany();
  const run = company.openRun;
  const [paying, setPaying] = useState<PayProgress | null>(null);
  const left = paying ? leftToPay(paying) : (company.escrow ?? 0n);
  let paid = "No run open";
  if (paying) paid = `${paying.from} of ${paying.payments.length}`;
  else if (run)
    paid = `${company.openPayees.filter(({ isPaid }) => isPaid).length} of ${run.payeeCount}`;
  const past = company.runs.filter((r) => r.isClosed);
  const totals = runTotals(activity);
  /** The contract can already count payments that the history has not read yet. */
  const totalOf = ({ id, paid: salaries }: Run): string => {
    const read = totals[id] ?? { salaries: 0, total: 0n };
    return read.salaries === salaries ? formatStroops(read.total) : "…";
  };
  const details: { label: string; value: string; copy?: string }[] = [
    { label: "Company", value: company.name ?? "" },
    {
      label: "Payroll contract",
      value: company.id ? shortAddress(company.id) : "",
      copy: company.id ?? undefined,
    },
    { label: "Employees", value: String(company.roster.length) },
    { label: "Payday", value: run?.isScheduled ? formatDateTime(run.opensAt) : "None scheduled" },
    { label: "Paid in this run", value: paid },
  ];

  return (
    <>
      <section className="grid">
        <div className="span-8">
          <CurrentRun paying={paying} onPaying={setPaying} />
        </div>
        <div className="span-4">
          <div className="card">
            <div className="card-strip">Run details</div>
            <div className="card-well">
              <dl className={styles.details}>
                {details.map((item) => (
                  <div key={item.label}>
                    <dt>{item.label}</dt>
                    <dd className="num">
                      <span key={item.value} className="swap">
                        {item.value}
                      </span>
                      {item.copy && (
                        <CopyButton
                          text={item.copy}
                          label={`Copy the ${item.label.toLowerCase()} address`}
                        />
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className={styles.total}>
                <span>Still to pay in this run, visible only to you</span>
                <b key={String(left)} className="num swap">
                  {formatStroops(left)} cUSDC
                </b>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="card" aria-label="Past runs">
        <div className="card-strip">Past runs</div>
        <div className={`card-well ${styles.past}`}>
          <ListFrame
            rows={6.5}
            count={past.length}
            emptyIcon={Receipt}
            emptyText="No past runs yet"
            label="Past runs"
            headings={RUN_HEADINGS}
            isOrdered
            className={styles.runs}
          >
            {past.map((r) => (
              <li key={r.id}>
                <span className={styles.run}>
                  <b>Run {r.id + 1}</b>
                  <span>{formatDateTime(r.opensAt)}</span>
                </span>
                <span className={styles.cell}>{formatDateTime(r.opensAt)}</span>
                <span className={styles.cell}>
                  {r.paid} of {r.payeeCount}
                </span>
                <span className={`num ${styles.sum}`}>{totalOf(r)}</span>
              </li>
            ))}
          </ListFrame>
        </div>
      </section>
    </>
  );
}
