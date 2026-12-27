"use client";

import { BookOpen, Export } from "@phosphor-icons/react/ssr";
import type { Activity } from "@sealary/sdk";
import { Icon } from "@/components/ui/Icon";
import { ListFrame } from "@/components/ui/ListFrame";
import { describeActivity, signedAmount } from "@/lib/activity-view";
import { downloadCsv } from "@/lib/download-csv";
import { formatDateTime, formatStroops, plainStroops } from "@/lib/format";
import styles from "./LedgerCard.module.css";

const KIND_LABEL: Record<Activity["kind"], string> = {
  deposit: "Converted to cUSDC",
  withdraw: "Converted to USDC",
  received: "Received",
  salary: "Salary",
  sent: "Sent",
  merge: "Made spendable",
  escrow: "Payroll total",
  returned: "Returned from payroll",
  payroll: "Salary",
  payroll_fee: "Payroll fee",
  salary_returned: "Salary taken back",
  relay_fee: "Relayer fee",
  budget: "Set aside for an agent",
  budget_returned: "Returned from an agent",
  agent_payment: "Agent payment",
};

const HEADINGS = [
  { label: "Date" },
  { label: "Description" },
  { label: "Type" },
  { label: "Amount in cUSDC", isEnd: true },
];

/** A salary changes the balance by nothing, because the total of its run already did; the amount is in its own column. */
function download(rows: Activity[], names: Record<string, string>) {
  downloadCsv("sealary-ledger.csv", [
    [
      "Time (UTC)",
      "Type",
      "Description",
      "Counterparty",
      "Amount (cUSDC)",
      "Balance change (cUSDC)",
      "Transaction",
    ],
    ...rows.map((a) => [
      a.at ? new Date(a.at * 1000).toISOString() : `ledger ${a.ledger}`,
      KIND_LABEL[a.kind],
      describeActivity(a, names),
      a.counterparty ?? "",
      plainStroops(a.amount),
      plainStroops(signedAmount(a)),
      a.txHash,
    ]),
  ]);
}

/** Decrypted movements of one account, newest first, with a CSV export. */
export function LedgerCard({
  title,
  rows,
  names = {},
  isLoading,
  emptyText,
  problem,
}: {
  title: string;
  rows: Activity[];
  names?: Record<string, string>;
  isLoading: boolean;
  emptyText: string;
  /** The banner that says why the ledger could not be read. */
  problem?: React.ReactNode;
}) {
  const newestFirst = [...rows].reverse();
  return (
    <div className="card">
      <div className="card-strip">
        <span>{title}</span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => download(rows, names)}
          disabled={rows.length === 0}
        >
          <Icon icon={Export} size={16} />
          Export CSV
        </button>
      </div>
      <div className={`card-well ${styles.ledger}`}>
        {problem}
        <ListFrame
          rows={8.5}
          rowHeight={48}
          isStretched
          count={rows.length}
          isLoading={isLoading}
          emptyIcon={BookOpen}
          emptyText={emptyText}
          label={title}
          headings={HEADINGS}
          isOrdered
          className={styles.list}
        >
          {newestFirst.map((a) => (
            <li key={a.id}>
              <span className={styles.date}>
                {a.at ? formatDateTime(a.at) : `Ledger ${a.ledger}`}
              </span>
              <span className={styles.name}>{describeActivity(a, names)}</span>
              <span className={styles.run}>{KIND_LABEL[a.kind]}</span>
              <span className={`num ${styles.amount}`}>{formatStroops(a.amount)}</span>
            </li>
          ))}
        </ListFrame>
      </div>
    </div>
  );
}
