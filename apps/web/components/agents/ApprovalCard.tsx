"use client";

import { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import type { Approval } from "@/lib/agent/use-approvals";
import { initials } from "@/lib/format";
import styles from "./ApprovalDialog.module.css";

/** A click or key press meant for what was on screen before the approval appeared must not approve it. */
const ARM_MS = 700;

type ApprovalCardProps = {
  approval: Approval;
  titleId: string;
  onAnswer(isApproved: boolean): void;
  onClose(): void;
};

/** What the agent wants to change, with the buttons that approve or decline it. */
export function ApprovalCard({ approval, titleId, onAnswer, onClose }: ApprovalCardProps) {
  const { plan, client, phase, step, error } = approval;
  const [isArmed, setIsArmed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsArmed(true), ARM_MS);
    return () => clearTimeout(timer);
  }, []);

  /** The tab says that an approval waits, since the owner may be looking at the agent's window. */
  useEffect(() => {
    if (phase !== "asking") return;
    const { title } = document;
    document.title = `Approve: ${plan.title}`;
    return () => {
      document.title = title;
    };
  }, [phase, plan.title]);

  return (
    <div className={styles.body}>
      <header className={styles.head}>
        <div>
          <h2 id={titleId}>{plan.title}</h2>
          <p>Asked for by {client}</p>
        </div>
        <button
          type="button"
          className="btn btn-quiet btn-icon"
          aria-label={phase === "asking" ? "Decline" : "Close"}
          onClick={onClose}
        >
          <Icon icon={X} />
        </button>
      </header>
      {error && <ProblemBanner text={error} />}
      {plan.people && plan.people.length > 0 && (
        <ul className={`scroll ${styles.people}`} tabIndex={0} aria-label="Employees">
          {plan.people.map(({ name, detail, amount, address }, i) => (
            <li key={i}>
              <div className={styles.person}>
                <span className={styles.avatar} aria-hidden="true">
                  {initials(name)}
                </span>
                <span className={styles.who}>
                  <strong>{name}</strong>
                  <span title={detail}>{detail}</span>
                </span>
                {amount && <span className={`num ${styles.amount}`}>{amount}</span>}
              </div>
              {address && <span className={`num ${styles.address}`}>{address}</span>}
            </li>
          ))}
        </ul>
      )}
      {plan.facts.length > 0 && (
        <dl className={styles.facts}>
          {plan.facts.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="num">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {plan.note && <p className={styles.note}>{plan.note}</p>}
      <div className={styles.buttons}>
        {phase === "failed" ? (
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        ) : (
          <>
            <button type="button" className="btn" onClick={onClose}>
              {phase === "asking" ? "Decline" : "Hide"}
            </button>
            <ActionButton
              className="btn btn-primary"
              step={phase === "running" ? step : null}
              disabled={!isArmed}
              onClick={() => onAnswer(true)}
            >
              {plan.approve}
            </ActionButton>
          </>
        )}
      </div>
    </div>
  );
}
