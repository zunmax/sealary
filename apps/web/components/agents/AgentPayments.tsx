"use client";

import { Receipt } from "@phosphor-icons/react/ssr";
import type { BudgetReceipt } from "@sealary/sdk";
import { ListFrame } from "@/components/ui/ListFrame";
import { budgetPayments } from "@/lib/activity-view";
import { nowSeconds } from "@/lib/calendar";
import { addressLabel, formatDateTime, formatStroops } from "@/lib/format";
import { useCompany } from "@/lib/stellar/company";
import { useSession } from "@/lib/stellar/session";
import type { BudgetView } from "@/lib/stellar/use-agent-budget";
import styles from "./Budget.module.css";

/** The budget contract forgets what a payment was for after this long. */
const RECEIPT_SECONDS = 90 * 86_400;

/** What the agent said a payment at `at` was for, by its `receipt`. */
function referenceOf(receipt: BudgetReceipt | undefined, at: number | null): string {
  if (receipt) return receipt.note?.reference ?? "Not readable";
  return at !== null && at < nowSeconds() - RECEIPT_SECONDS ? "Older than 90 days" : "…";
}

const HEADINGS = [
  { label: "Date" },
  { label: "Paid to" },
  { label: "For" },
  { label: "Amount in cUSDC", isEnd: true },
];

type AgentPaymentsProps = { view: BudgetView | null; isLoading: boolean };

/** What the agent paid with the key in use. The amounts come from the ledger, since the agent writes its own receipts. */
export function AgentPayments({ view, isLoading }: AgentPaymentsProps) {
  const { activity } = useSession();
  const { names } = useCompany();
  const payments = view ? budgetPayments(activity, view.slot.keys.contract) : [];
  const newestFirst = payments
    .map((payment, number) => ({
      payment,
      reference: referenceOf(view?.receipts.get(number), payment.at),
    }))
    .reverse();
  return (
    <div className="card">
      <div className="card-strip">Payments by the agent</div>
      <div className={`card-well ${styles.payments}`}>
        <ListFrame
          rows={5.5}
          rowHeight={48}
          count={payments.length}
          isLoading={isLoading}
          emptyIcon={Receipt}
          emptyText="No payments yet"
          label="Payments by the agent"
          headings={HEADINGS}
          isOrdered
          className={styles.list}
        >
          {newestFirst.map(({ payment, reference }) => (
            <li key={payment.id}>
              <span className={styles.date}>
                {payment.at ? formatDateTime(payment.at) : `Ledger ${payment.ledger}`}
              </span>
              <span className={styles.name}>{addressLabel(payment.counterparty, names)}</span>
              <span className={styles.reference} title={reference}>
                {reference}
              </span>
              <span className={`num ${styles.amount}`}>{formatStroops(payment.amount)}</span>
            </li>
          ))}
        </ListFrame>
      </div>
    </div>
  );
}
