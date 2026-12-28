"use client";

import { useState } from "react";
import { Wallet } from "@phosphor-icons/react/ssr";
import { SOURCE_CHAINS, sourceChain, type SourceChain, type Transfer } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { UnconfirmedTransfer, bridgeAmountError, bridgeUsdc } from "@/lib/bridge-transfer";
import { formatStroops, parseUsdc } from "@/lib/format";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import { NETWORK_LOGOS, useBridge } from "@/lib/use-bridge";
import { AmountInput } from "./AmountInput";
import { AmountOutput } from "./AmountOutput";
import { BalanceNote } from "./BalanceNote";
import { CoinSheet } from "./CoinSheet";
import { EthereumAccountButton } from "./EthereumAccountButton";
import { EthereumPrompt } from "./EthereumPrompt";
import { Leg } from "./Leg";
import { MaxNote } from "./MaxNote";
import { TransferLegs } from "./TransferLegs";
import styles from "./BridgeForm.module.css";
import legs from "./TransferLegs.module.css";

type BridgeFormProps = {
  /** Called as soon as the Ethereum wallet has sent the transfer, before its chain confirms it. */
  onSent: (transfer: Transfer, amount: bigint) => void;
  /** Called when the chain rejected a transfer that was reported as sent. */
  onFailed: (hash: string) => void;
};

/** Brings USDC from another network into the connected Stellar wallet. */
export function BridgeForm({ onSent, onFailed }: BridgeFormProps) {
  const session = useReadySession();
  const [prompt, setPrompt] = useState<"open" | "closing" | null>(null);
  /** The coin button while the sheet it opened is up. */
  const [coinButton, setCoinButton] = useState<HTMLButtonElement | null>(null);
  const [chain, setChain] = useState<SourceChain>(SOURCE_CHAINS[0]);
  const [amountText, setAmountText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const { domain } = chain;
  const amount = parseUsdc(amountText) ?? 0n;
  const { connection, balances, balance, circleFee, sealaryFee, received, ...bridge } = useBridge(
    chain,
    amount,
  );
  const { connected, isRestoring } = connection;
  const action = useAction(() => Promise.all([session.refresh(), bridge.reread()]));
  const problem = formError ?? action.error;

  const choose = (next: number) => {
    setChain(sourceChain(next) ?? chain);
    setFormError(null);
    action.clearError();
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    action.clearError();
    setFormError(null);
    if (!connected) return setPrompt("open");
    const error = bridgeAmountError(chain, amount, balance);
    if (error) return setFormError(error);
    void action.run(async (progress) => {
      const order = { source: connected, chain, amount, onSent, onFailed };
      await bridgeUsdc(session, order, progress).catch((e: unknown) => {
        if (e instanceof UnconfirmedTransfer) setAmountText("");
        throw e;
      });
      setAmountText("");
    });
  };

  return (
    <CoinSheet
      title="Choose a network"
      choices={SOURCE_CHAINS.map((source) => ({
        id: source.domain,
        token: "USDC",
        networkLogo: NETWORK_LOGOS[source.domain],
        name: source.name,
        detail: "USDC",
        amount: balances[source.domain],
      }))}
      selected={domain}
      opener={coinButton}
      onChoose={choose}
      onClose={() => setCoinButton(null)}
    >
      <div className="card">
        <div className="card-strip">
          <span>Bridge</span>
          {connected && (
            <EthereumAccountButton
              connected={connected}
              disabled={action.isBusy}
              onClick={() => setPrompt("open")}
            />
          )}
        </div>
        <form className={`card-well ${legs.form}`} onSubmit={submit} noValidate>
          {problem ? (
            <ProblemBanner text={problem} />
          ) : (
            bridge.unread && <ProblemBanner text={bridge.unread} onRetry={bridge.reread} />
          )}
          <TransferLegs
            from={
              <Leg
                label="You send"
                note={
                  balance !== undefined &&
                  (bridge.canSendAll ? (
                    <MaxNote
                      label="Available"
                      amount={balance}
                      disabled={action.isBusy}
                      onMax={setAmountText}
                    />
                  ) : (
                    <BalanceNote label="Available" amount={balance} />
                  ))
                }
              >
                <AmountInput
                  token="USDC"
                  place={chain.name}
                  networkLogo={NETWORK_LOGOS[domain]}
                  picker={{ open: coinButton !== null, onOpen: setCoinButton }}
                  value={amountText}
                  disabled={action.isBusy}
                  onChange={setAmountText}
                />
              </Leg>
            }
            to={
              <Leg label="You receive" note={<span>At least</span>}>
                <AmountOutput
                  token="USDC"
                  place="Stellar testnet"
                  networkLogo="/networks/stellar.svg"
                >
                  {received === null ? "…" : formatStroops(received)}
                </AmountOutput>
              </Leg>
            }
          />
          <dl className={styles.details}>
            <div>
              <dt>Estimated time</dt>
              <dd>Usually under 2 min</dd>
            </div>
            <div>
              <dt>Circle fee</dt>
              <dd className="num">
                {circleFee === null ? "…" : `Up to ${formatStroops(circleFee)}`}
              </dd>
            </div>
            <div>
              <dt>Sealary fee</dt>
              <dd className="num">{sealaryFee === null ? "…" : formatStroops(sealaryFee)}</dd>
            </div>
          </dl>
          <div className={legs.buttons}>
            <ActionButton
              type="submit"
              className="btn btn-primary"
              step={action.step}
              isDone={action.isDone}
              doneText="Sent"
              icon={connected ? undefined : Wallet}
              disabled={isRestoring}
            >
              {connected ? "Bridge USDC" : "Connect Ethereum wallet"}
            </ActionButton>
          </div>
        </form>
        {prompt && (
          <EthereumPrompt
            connection={connection}
            open={prompt === "open"}
            onClose={() => setPrompt("closing")}
            onClosed={() => setPrompt(null)}
          />
        )}
      </div>
    </CoinSheet>
  );
}
