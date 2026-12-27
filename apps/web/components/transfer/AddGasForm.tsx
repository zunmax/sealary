"use client";

import { useState } from "react";
import { ActionButton } from "@/components/ui/ActionButton";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { formatStroops, parseUsdc } from "@/lib/format";
import { isGasLow } from "@/lib/gas-balance";
import { useReadySession } from "@/lib/stellar/session";
import type { useAction } from "@/lib/stellar/use-action";
import { addGas } from "@/lib/wallet-actions";
import { AmountInput } from "./AmountInput";
import { AmountOutput } from "./AmountOutput";
import { Leg } from "./Leg";
import { MaxNote } from "./MaxNote";
import { TransferLegs } from "./TransferLegs";
import styles from "./TransferLegs.module.css";

/** In XLM. */
const QUICK_AMOUNTS = ["10", "25", "50"] as const;

type AddGasFormProps = {
  action: ReturnType<typeof useAction>;
  /** True while another action moves the same balances. */
  isBlocked: boolean;
  /** Shown beside the title. */
  tabs: React.ReactNode;
};

/** Moves XLM from a company's connected wallet into its gas. */
export function AddGasForm({ action, isBlocked, tabs }: AddGasFormProps) {
  const session = useReadySession();
  const { balances, wallet, feeBalance } = session;
  const [amountText, setAmountText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const available = balances?.spareXlm ?? null;
  const problem = formError ?? action.error;
  const typed = parseUsdc(amountText) ?? 0n;

  const help =
    feeBalance !== null && isGasLow(feeBalance)
      ? "Your company has little gas. Add some now, or let the next payroll run take what is missing from your wallet. Your wallet asks you to approve."
      : "Your wallet asks you to approve. The XLM pays your company's network fees.";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (available === null) return;
    action.clearError();
    const amount = parseUsdc(amountText);
    if (amount === null) return setFormError("Enter an amount above zero, with up to 7 decimals.");
    if (amount > available)
      return setFormError(`Your connected wallet can add up to ${formatStroops(available)} XLM.`);
    setFormError(null);
    void action.run(async (progress) => {
      await addGas(session, amount, progress);
      setAmountText("");
    });
  };

  return (
    <div className="card">
      <div className="card-strip">
        <span>Add gas</span>
        {tabs}
      </div>
      <form className={`card-well ${styles.form}`} onSubmit={submit} noValidate>
        {problem && <ProblemBanner text={problem} />}
        <TransferLegs
          from={
            <Leg
              label="From"
              note={
                <MaxNote
                  label="Available"
                  amount={available}
                  disabled={action.isBusy}
                  onMax={setAmountText}
                />
              }
            >
              <AmountInput
                token="XLM"
                place={wallet?.name ?? "Your wallet"}
                value={amountText}
                disabled={action.isBusy}
                onChange={setAmountText}
              />
            </Leg>
          }
          to={
            <Leg label="Gas after that" note={null}>
              <AmountOutput token="XLM" place="Gas">
                {feeBalance === null ? "…" : formatStroops(feeBalance + typed)}
              </AmountOutput>
            </Leg>
          }
        />
        <div className={styles.amounts}>
          {QUICK_AMOUNTS.map((amount) => (
            <button
              key={amount}
              type="button"
              className="btn btn-sm"
              disabled={action.isBusy}
              onClick={() => setAmountText(amount)}
            >
              {amount} XLM
            </button>
          ))}
        </div>
        <p className={styles.help}>{help}</p>
        <div className={styles.buttons}>
          <ActionButton
            type="submit"
            className="btn btn-primary"
            step={action.step}
            isDone={action.isDone}
            doneText="Added"
            disabled={isBlocked || available === null}
          >
            Add gas
          </ActionButton>
        </div>
      </form>
    </div>
  );
}
