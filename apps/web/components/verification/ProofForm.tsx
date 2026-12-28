"use client";

import { useState } from "react";
import { ActionButton } from "@/components/ui/ActionButton";
import { CodeBox } from "@/components/ui/CodeBox";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { Select } from "@/components/ui/Select";
import { parseRequest, requestCheckNumber } from "@/lib/disclosure";
import { formatStroops } from "@/lib/format";
import { proofShows, provablePayments, provingStep } from "@/lib/provable-payments";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import { useSalaries } from "@/lib/stellar/use-salaries";
import styles from "./Verification.module.css";

/** Takes a verifier's request and the payment to prove, and builds the proof to send back. */
export function ProofForm() {
  const session = useReadySession();
  const { salaries, error: salaryError } = useSalaries();
  const received = provablePayments(session, salaries ?? []);
  const isRead = session.state !== null && (salaries !== null || salaryError !== null);
  const [requestText, setRequestText] = useState("");
  const request = parseRequest(requestText);
  const [paymentId, setPaymentId] = useState("");
  const [proof, setProof] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const action = useAction();
  /** History can load after this mounts, so an unset or stale choice means the first payment, as the list shows. */
  const payment = received.find((a) => a.id === paymentId) ?? received[0];
  const problem = formError ?? action.error ?? salaryError;

  /** A proof answers one request about one payment, so changing either one clears it. */
  const clearProof = () => {
    setProof(null);
    setFormError(null);
    action.clearError();
  };

  const build = () => {
    clearProof();
    if (!request)
      return setFormError('Paste the request exactly as you received it. It starts with {"nu".');
    if (!payment) return;
    /** Keeps the proven payment chosen when a newer one arrives at the top of the list. */
    setPaymentId(payment.id);
    void action.run(async (progress) => {
      progress(provingStep(payment));
      setProof(JSON.stringify(await payment.prove(request)));
    });
  };

  return (
    <>
      {problem && <ProblemBanner text={problem} />}
      <label className="field">
        Their request
        <textarea
          className={`input num scroll ${styles.area}`}
          value={requestText}
          disabled={action.isBusy}
          onChange={(e) => {
            setRequestText(e.target.value);
            clearProof();
          }}
          spellCheck={false}
        />
      </label>
      {request && (
        <p className={styles.help}>
          Ask them whether their check number is <b>{requestCheckNumber(request)}</b>. If it is
          another one, somebody swapped the request and would get your proof.
        </p>
      )}
      <Select
        label="Payment"
        options={received.map(({ id, title, amount, when }) => ({
          value: id,
          label: `${title} · ${formatStroops(amount)} cUSDC · ${when}`,
        }))}
        value={payment?.id ?? ""}
        disabled={action.isBusy}
        placeholder={isRead ? "No payments received yet" : "Reading your transactions"}
        onChange={(id) => {
          setPaymentId(id);
          clearProof();
        }}
      />
      {payment && !payment.needsWallet && <p className={styles.help}>{proofShows(payment)}</p>}
      <ActionButton
        className={`btn btn-primary ${styles.build}`}
        step={action.step}
        isDone={action.isDone && proof !== null}
        doneText="Proof ready"
        disabled={!payment}
        onClick={build}
      >
        Build proof
      </ActionButton>
      {proof && (
        <div className={`field ${styles.result}`}>
          Send this proof back to them
          <CodeBox shown={`${proof.slice(0, 160)}…`} text={proof} label="Copy the proof" />
        </div>
      )}
    </>
  );
}
