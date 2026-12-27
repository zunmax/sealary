"use client";

import { useState } from "react";
import { RELAY_FEE } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { hasMoney, linkWarning, sendable, type Balance } from "@/lib/balances";
import { formatStroops, parseUsdc } from "@/lib/format";
import { GAS_MISSING } from "@/lib/gas-balance";
import { isAccountAddress, isStellarAddress } from "@/lib/stellar/address";
import type { FeePayer } from "@/lib/stellar/relayer";
import type { useAction } from "@/lib/stellar/use-action";
import { useFeePayer } from "@/lib/stellar/use-fee-payer";
import { AddressInput } from "./AddressInput";
import { AmountInput } from "./AmountInput";
import { CoinSheet } from "./CoinSheet";
import { FeePicker } from "./FeePicker";
import { Leg } from "./Leg";
import { MaxNote } from "./MaxNote";
import { TransferLegs } from "./TransferLegs";
import styles from "./TransferLegs.module.css";

const VERBS = {
  Send: { confirm: "Confirm send", doneText: "Sent" },
  Withdraw: { confirm: "Confirm withdrawal", doneText: "Withdrawn" },
} as const;

/** A checked payment, waiting to be sent. */
type Order = { source: Balance; amount: bigint; to: string; payer: FeePayer };

type SendFormProps = {
  verb?: keyof typeof VERBS;
  /** What can be sent from. The first one with money in it is chosen at the start. */
  balances: [Balance, ...Balance[]];
  action: ReturnType<typeof useAction>;
  /** True while another action moves the same balances. */
  isBlocked: boolean;
  /** Shown beside the title. */
  tabs?: React.ReactNode;
};

/** Sends money from one of a wallet's balances to a Stellar address. */
export function SendForm({ verb = "Send", balances, action, isBlocked, tabs }: SendFormProps) {
  const [chosen, setChosen] = useState("");
  const [amountText, setAmountText] = useState("");
  const [toText, setToText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  /** Money that was sent cannot be taken back, and most balances ask no wallet, so each payment is confirmed here first. */
  const [confirming, setConfirming] = useState<Order | null>(null);
  /** The coin button while the sheet it opened is up. */
  const [coinButton, setCoinButton] = useState<HTMLButtonElement | null>(null);
  const isLocked = action.isBusy || confirming !== null;
  const problem = formError ?? action.error;

  const source = balances.find(({ id }) => id === chosen) ?? balances.find(hasMoney) ?? balances[0];
  const { token, own } = source;
  const isToOwn = toText.trim() === own;
  const warning = linkWarning(source, toText.trim());
  const fee = useFeePayer(source);
  const { payer } = fee;
  const relayerFee = payer === "relayer" ? RELAY_FEE : 0n;
  const all = sendable(source, payer);
  /** What can leave once the relayer has its fee. */
  const available = all === null ? null : all > relayerFee ? all - relayerFee : 0n;

  const choose = (id: Balance["id"]) => {
    setChosen(id);
    setAmountText("");
    setToText("");
    setFormError(null);
    action.clearError();
  };

  /** From the first digit on, a balance that fills up in the meantime no longer changes which one is sent from. */
  const enterAmount = (text: string) => {
    setChosen(source.id);
    setAmountText(text);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (confirming) return send(confirming);
    if (available === null) return;
    action.clearError();
    const amount = parseUsdc(amountText);
    if (amount === null) return setFormError("Enter an amount above zero, with up to 7 decimals.");
    if (amount > available)
      return setFormError(
        `You can ${verb.toLowerCase()} up to ${formatStroops(available)} ${token}${payer === "relayer" ? " after the relayer's fee" : ""}.`,
      );
    const to = toText.trim();
    if (token === "cUSDC" && (!isAccountAddress(to) || to === source.holder))
      return setFormError("Enter the private address of someone else. It starts with C.");
    if (!isStellarAddress(to))
      return setFormError("Enter the address to send to. It starts with G or C.");
    if (to === source.holder)
      return setFormError("This balance is already at that address. Enter another one.");
    if (fee.isGasMissing) return setFormError(GAS_MISSING);
    setFormError(null);
    setConfirming({ source, amount, to, payer });
  };

  const send = (order: Order) => {
    setConfirming(null);
    void action.run(async (progress) => {
      await order.source.send(order.to, order.amount, progress, order.payer);
      setAmountText("");
      setToText("");
    });
  };

  return (
    <CoinSheet
      title="Send from"
      choices={balances.map((balance) => ({
        id: balance.id,
        token: balance.token,
        name: balance.name,
        detail: balance.detail,
        amount: sendable(balance, fee.payerOf(balance)),
      }))}
      selected={source.id}
      opener={coinButton}
      onChoose={choose}
      onClose={() => setCoinButton(null)}
    >
      <div className="card">
        <div className="card-strip">
          <span>{verb}</span>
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
                    disabled={isLocked}
                    onMax={enterAmount}
                  />
                }
              >
                <AmountInput
                  token={token}
                  place={source.place}
                  picker={
                    balances.length > 1
                      ? { open: coinButton !== null, onOpen: setCoinButton }
                      : undefined
                  }
                  value={amountText}
                  disabled={isLocked}
                  onChange={enterAmount}
                />
              </Leg>
            }
            to={
              <Leg
                label="To"
                note={
                  !own ? (
                    <span>Starts with {token === "cUSDC" ? "C" : "G or C"}</span>
                  ) : isToOwn ? (
                    <span>Goes to your connected wallet</span>
                  ) : (
                    <button
                      type="button"
                      className={styles.link}
                      disabled={isLocked}
                      onClick={() => setToText(own)}
                    >
                      Use your connected wallet
                    </button>
                  )
                }
              >
                <AddressInput
                  label="Recipient address"
                  placeholder={
                    token === "cUSDC" ? "Recipient's Sealary address" : "Stellar address"
                  }
                  value={toText}
                  disabled={isLocked}
                  onChange={setToText}
                />
              </Leg>
            }
          />
          {token !== "XLM" && (
            <FeePicker choice={fee} relayerFee={RELAY_FEE} token={token} disabled={isLocked} />
          )}
          <p
            key={`${source.id}-${warning}-${confirming !== null}`}
            className={`swap ${styles.help}`}
            role={confirming ? "status" : undefined}
          >
            {confirming ? (
              <>
                {verb} {formatStroops(confirming.amount)} {confirming.source.token} to{" "}
                <span className="num address">{confirming.to}</span>
                {confirming.payer === "relayer" &&
                  `, and ${formatStroops(RELAY_FEE)} ${confirming.source.token} to the relayer`}
                ? This is final.{warning && ` ${warning}`}
              </>
            ) : (
              (warning ?? source.help)
            )}
          </p>
          <div className={styles.buttons}>
            {confirming && (
              <button type="button" className="btn" onClick={() => setConfirming(null)}>
                Cancel
              </button>
            )}
            {/** The button becomes Confirm under the pointer, so the second click of a double click is ignored. */}
            <ActionButton
              type="submit"
              className="btn btn-primary"
              step={action.step}
              isDone={action.isDone && !confirming}
              doneText={VERBS[verb].doneText}
              disabled={isBlocked || available === null}
              onClick={(event) => event.detail > 1 && event.preventDefault()}
            >
              {confirming ? VERBS[verb].confirm : verb}
            </ActionButton>
          </div>
        </form>
      </div>
    </CoinSheet>
  );
}
