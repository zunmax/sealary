"use client";

import { useState } from "react";
import { Check, PaperPlaneTilt, Receipt } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { ListFrame } from "@/components/ui/ListFrame";
import styles from "./RunBoard.module.css";

export type Payee = {
  address: string;
  name: string;
  /** Their role, or that they left the payroll. */
  note: string;
  amount: string;
  status: "waiting" | "paying" | "paid";
};

type RunBoardProps = {
  payees: Payee[];
  /** Payments are being sent, so a narrow board keeps showing the Paying column between transactions. */
  isSending: boolean;
  boardRef?: React.Ref<HTMLDivElement>;
};

const columns = [
  { status: "waiting", label: "Waiting", icon: Receipt, emptyText: "Nobody waiting" },
  { status: "paying", label: "Paying", icon: PaperPlaneTilt, emptyText: "Nobody being paid" },
  { status: "paid", label: "Paid", icon: Check, emptyText: "No payments yet" },
] as const;

/** A card's 62px and the 6px gap under it. */
export const CARD_PITCH = 68;

/** The run's payees in three columns; where the board is narrow, buttons choose the one column that shows. */
export function RunBoard({ payees, isSending, boardRef }: RunBoardProps) {
  const [chosen, setChosen] = useState<Payee["status"] | null>(null);
  /** `isSending` as this board last rendered it. */
  const [isShowingSending, setIsShowingSending] = useState(isSending);
  /** When payments start or end, the column that matters now shows, whichever one was chosen before. */
  if (isSending !== isShowingSending) {
    setIsShowingSending(isSending);
    setChosen(null);
  }
  const inColumn = (status: Payee["status"]) => payees.filter((payee) => payee.status === status);
  const isEveryonePaid = payees.length > 0 && payees.every((payee) => payee.status === "paid");
  const shown = chosen ?? (isSending ? "paying" : isEveryonePaid ? "paid" : "waiting");

  return (
    <div className={styles.board}>
      <div className={`tabs ${styles.switch}`} role="group" aria-label="Column">
        {columns.map(({ status, label }) => (
          <button
            key={status}
            type="button"
            aria-pressed={status === shown}
            onClick={() => setChosen(status)}
          >
            {label} <span className="num">{inColumn(status).length}</span>
          </button>
        ))}
      </div>
      <div className={styles.columns} ref={boardRef}>
        {columns.map((column) => {
          /** Payments go out in the order of the list, so the latest one paid is the last and goes on top. */
          const cards =
            column.status === "paid" ? inColumn("paid").reverse() : inColumn(column.status);
          return (
            <section
              key={column.status}
              className={styles.column}
              data-column={column.status}
              data-shown={column.status === shown || undefined}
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
                emptyText={column.emptyText}
                label={`${column.label} employees`}
                isStretched
                className={styles.cards}
              >
                {cards.map((payee) => (
                  <li
                    key={payee.address}
                    className={styles.card}
                    data-card={payee.address}
                    data-status={payee.status}
                  >
                    <b>{payee.name}</b>
                    <span className={`num ${styles.amount}`}>{payee.amount}</span>
                    <span className={styles.note}>
                      {payee.status === "paying" && (
                        <i className={styles.spinner} aria-hidden="true" />
                      )}
                      {payee.status === "paid" && <Icon icon={Check} size={13} />}
                      <span>
                        {payee.status === "paying"
                          ? "Paying"
                          : payee.status === "paid"
                            ? "Paid"
                            : payee.note}
                      </span>
                    </span>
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
