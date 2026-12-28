"use client";

import { useState } from "react";
import { SealCheck } from "@phosphor-icons/react/ssr";
import type { ProvenPayment } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { CodeBox } from "@/components/ui/CodeBox";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { parsePending, parseProof, requestCheckNumber } from "@/lib/disclosure";
import { formatDateTimeInFull, formatStroops } from "@/lib/format";
import { PENDING_REQUEST_KEY, checkProof, newProofRequest } from "@/lib/payment-proof";
import { openHistory } from "@/lib/stellar/history";
import { useAction } from "@/lib/stellar/use-action";
import { useStored } from "@/lib/use-stored";
import styles from "./Verification.module.css";

/** The verifier's side: ask for a proof, then check the one that comes back. No wallet needed. */
export function CheckProof() {
  const [history] = useState(openHistory);
  const [pendingText, setPendingText] = useStored(PENDING_REQUEST_KEY);
  const pending = parsePending(pendingText);
  const [bundleText, setBundleText] = useState("");
  const [checked, setChecked] = useState<ProvenPayment | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const action = useAction();
  const problem = formError ?? action.error;

  const create = () => {
    setPendingText(JSON.stringify(newProofRequest()));
    setChecked(null);
    setBundleText("");
    setFormError(null);
    action.clearError();
  };

  const verify = () => {
    if (!pending) return;
    action.clearError();
    const bundle = parseProof(bundleText);
    if (!bundle)
      return setFormError(
        'Paste the proof exactly as you received it. It starts with {"salary" or {"circuitId".',
      );
    setFormError(null);
    void action.run(async (progress) => {
      progress("Checking the proof");
      setChecked(await checkProof(history, pending, bundle));
      setPendingText(null);
    });
  };

  return (
    <div className="card">
      <div className="card-strip">Verify a payment proof</div>
      <div className="card-well">
        {problem && <ProblemBanner text={problem} />}
        <p className={styles.help}>
          Send someone a request, and check the proof of one payment they send back. You need no
          wallet for this.
        </p>
        {pending ? (
          <div className={`field ${styles.result}`}>
            1. Send this request
            <CodeBox
              shown={`${JSON.stringify(pending.request).slice(0, 120)}…`}
              text={JSON.stringify(pending.request)}
              label="Copy the request"
            />
            <p className={styles.help}>
              Tell them its check number <b>{requestCheckNumber(pending.request)}</b> in a call, so
              that they know nobody swapped the request.
            </p>
          </div>
        ) : (
          <button type="button" className="btn" onClick={create}>
            Create a request
          </button>
        )}
        {pending && (
          <>
            <label className="field">
              2. Paste the proof they send back
              <textarea
                className={`input num scroll ${styles.area}`}
                value={bundleText}
                onChange={(e) => setBundleText(e.target.value)}
                spellCheck={false}
              />
            </label>
            <ActionButton
              className="btn btn-primary"
              step={action.step}
              disabled={action.isBusy || bundleText.trim() === ""}
              onClick={verify}
            >
              Check proof
            </ActionButton>
          </>
        )}
        {checked && (
          <div className={styles.verified} aria-live="polite">
            <div className={styles.verifiedHead}>
              <Icon icon={SealCheck} size={20} />
              Proof checked against Stellar
            </div>
            <dl>
              <div>
                <dt>Amount received</dt>
                <dd className="num">{formatStroops(checked.amount)} cUSDC</dd>
              </div>
              <div>
                <dt>Paid by</dt>
                <dd className="num address">{checked.payer}</dd>
              </div>
              <div>
                <dt>Received by</dt>
                <dd className="num address">{checked.recipient}</dd>
              </div>
              <div>
                <dt>When</dt>
                <dd>
                  {checked.at ? formatDateTimeInFull(checked.at) : `Ledger ${checked.ledger}`}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
