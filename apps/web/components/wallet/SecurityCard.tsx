"use client";

import { AccountClient } from "@sealary/sdk";
import { ShieldCheck, Warning } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { useCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import styles from "./SecurityCard.module.css";

/** A Sealary account's post-quantum switch. */
export function SecurityCard() {
  const { client, accountId, actor, secrets, isPostQuantum } = useReadySession();
  const { refresh } = useCompany();
  const action = useAction(refresh);

  const toggle = () =>
    action.run(async (progress) => {
      progress(isPostQuantum ? "Turning it off" : "Turning it on");
      await new AccountClient(client, accountId).setPostQuantum(
        actor,
        secrets.signing,
        !isPostQuantum,
      );
    });

  return (
    <div className="card">
      <div className="card-strip">
        <span>Post-quantum protection</span>
        <span
          key={String(isPostQuantum)}
          className={`swap ${isPostQuantum ? "chip chip-good" : "chip chip-plain"}`}
        >
          {isPostQuantum && <Icon icon={ShieldCheck} size={14} />}
          {isPostQuantum ? "On" : "Off"}
        </span>
      </div>
      <div className={`card-well ${styles.well}`}>
        {action.error && <ProblemBanner text={action.error} />}
        <p key={String(isPostQuantum)} className="swap">
          {isPostQuantum
            ? "Each transaction also needs an ML-DSA signature, made to resist quantum computers. It costs a little more."
            : "Transactions need only the usual signature. Turn this on to add an ML-DSA signature to each one."}
        </p>
        {isPostQuantum === false && (
          <div className="warn-note swap" role="note">
            <Icon icon={Warning} size={18} />
            <span>
              A future quantum computer could move this money and open your shared ledger.
            </span>
          </div>
        )}
        <ActionButton
          className={isPostQuantum ? "btn" : "btn btn-primary"}
          step={action.step}
          isDone={action.isDone}
          doneText={isPostQuantum ? "Turned on" : "Turned off"}
          disabled={isPostQuantum === null}
          onClick={toggle}
        >
          {isPostQuantum ? "Turn off" : "Turn on"}
        </ActionButton>
      </div>
    </div>
  );
}
