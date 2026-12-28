"use client";

import { useState } from "react";
import { Wallet } from "@phosphor-icons/react/ssr";
import { DEPLOYMENT, SOURCE_CHAINS, depositFee, sourceChain, type Transfer } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import {
  UnconfirmedTransfer,
  bridgeAmountError,
  bridgeUsdc,
  waitForArrival,
} from "@/lib/bridge-transfer";
import { formatStroops, parseUsdc, plainStroops } from "@/lib/format";
import type { Progress } from "@/lib/payroll-run";
import { explain } from "@/lib/stellar/errors";
import { useReadySession } from "@/lib/stellar/session";
import type { useAction } from "@/lib/stellar/use-action";
import { NETWORK_LOGOS, useBridge } from "@/lib/use-bridge";
import { NotSpendableYet, TEST_PURCHASE, buyTestUsdc, shield } from "@/lib/wallet-actions";
import { AmountInput } from "./AmountInput";
import { AmountOutput } from "./AmountOutput";
import { BalanceNote } from "./BalanceNote";
import type { Coin } from "./CoinFace";
import { CoinSheet } from "./CoinSheet";
import { ConvertRoute } from "./ConvertRoute";
import { EthereumAccountButton } from "./EthereumAccountButton";
import { EthereumPrompt } from "./EthereumPrompt";
import { Leg } from "./Leg";
import { MaxNote } from "./MaxNote";
import { TransferLegs } from "./TransferLegs";
import styles from "./TransferLegs.module.css";

/** Where the money comes from: USDC in the connected wallet, its XLM, or USDC on another chain, by Circle's number for it. */
type Source = "wallet" | "xlm" | number;

const COMPANY = { token: "cUSDC", place: "Company" } as const;

type ConvertFormProps = {
  action: ReturnType<typeof useAction>;
  /** True while another action moves the same balances. */
  isBlocked: boolean;
  /** Called as soon as the Ethereum wallet has sent a transfer, before its chain confirms it. */
  onSent: (transfer: Transfer, amount: bigint) => void;
  /** Called when the chain rejected a transfer that was reported as sent. */
  onFailed: (hash: string) => void;
  /** Shown beside the title. */
  tabs: React.ReactNode;
};

/** Turns what an employer has into the company's private cUSDC. XLM is spent on USDC first, and USDC on another chain comes
to the connected wallet first. */
export function ConvertForm({ action, isBlocked, onSent, onFailed, tabs }: ConvertFormProps) {
  const session = useReadySession();
  const { wallet, balances, state, shieldCredit } = session;
  const [source, setSource] = useState<Source>("wallet");
  const [amountText, setAmountText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  /** Whether the money of the conversion that runs is in the connected wallet already. */
  const [isInWallet, setIsInWallet] = useState(false);
  const [prompt, setPrompt] = useState<"open" | "closing" | null>(null);
  /** The coin button while the sheet it opened is up. */
  const [coinButton, setCoinButton] = useState<HTMLButtonElement | null>(null);

  const walletName = wallet?.name ?? "your wallet";
  const chain = typeof source === "number" ? sourceChain(source) : undefined;
  const amount = parseUsdc(amountText) ?? 0n;
  const bridge = useBridge(chain ?? SOURCE_CHAINS[0], amount);
  const { connected } = bridge.connection;
  const usdc = balances?.usdc ?? null;

  /** The USDC that reaches the connected wallet, and what is left of it for the company; `null` until the fees are read. */
  const arriving = chain ? bridge.received : amount;
  const converted =
    arriving === null ? null : arriving - depositFee(DEPLOYMENT, arriving, shieldCredit ?? 0n);
  const problem = formError ?? action.error;

  const choose = (next: Source) => {
    setSource(next);
    setAmountText(next === "xlm" ? plainStroops(TEST_PURCHASE) : "");
    setFormError(null);
    action.clearError();
  };

  const amountError = (): string | undefined => {
    if (chain) return bridgeAmountError(chain, amount, bridge.balance);
    if (amount === 0n) return "Enter an amount above zero, with up to 7 decimals.";
    if (source === "wallet" && usdc !== null && amount > usdc)
      return `Your connected wallet has ${formatStroops(usdc)} USDC. Select the USDC button to use test XLM or another network.`;
  };

  /** Gets the USDC into the connected wallet, and says how much of it there is to convert. */
  const collect = async (progress: Progress): Promise<bigint> => {
    if (source === "xlm") await buyTestUsdc(session, amount, progress);
    if (!chain || !connected) return amount;
    const order = { source: connected, chain, amount, onSent, onFailed };
    try {
      const { transfer, received } = await bridgeUsdc(session, order, progress);
      await waitForArrival(session, transfer, progress);
      return received;
    } catch (e) {
      /** The transfer is on its way for good, so the form must not offer to send the same amount again. */
      if (e instanceof UnconfirmedTransfer) {
        setSource("wallet");
        setAmountText("");
      }
      throw e;
    }
  };

  const convert = async (progress: Progress) => {
    const collected = await collect(progress);
    setIsInWallet(true);
    await shield(session, "employer", collected, progress).catch((e: unknown) => {
      if (e instanceof NotSpendableYet) {
        setSource("wallet");
        setAmountText("");
        throw e;
      }
      if (source === "wallet") throw e;
      setSource("wallet");
      setAmountText(plainStroops(collected));
      throw new Error(
        `${explain(e)} This form now converts from your connected wallet. If the ${formatStroops(collected)} USDC is still there, select Convert to cUSDC to try again.`,
      );
    });
    setAmountText("");
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    action.clearError();
    setFormError(null);
    if (chain && !connected) return setPrompt("open");
    const error = amountError();
    if (error) return setFormError(error);
    setIsInWallet(source === "wallet");
    void action.run(convert).then(bridge.reread);
  };

  const inWallet = { token: "USDC", place: walletName } as const;
  const from: Coin & { place: string } = chain
    ? { token: "USDC", place: chain.name, networkLogo: NETWORK_LOGOS[chain.domain] }
    : source === "xlm"
      ? { token: "XLM", place: walletName }
      : inWallet;
  const stops = source === "wallet" ? [from, COMPANY] : [from, inWallet, COMPANY];
  /** The first coin is where the money starts, so the last one is reached only when all of it is done. */
  const reached = action.isDone
    ? stops.length
    : !action.isBusy
      ? 0
      : isInWallet
        ? stops.length - 1
        : 1;

  const note = chain ? (
    bridge.balance !== undefined &&
    (bridge.canSendAll ? (
      <MaxNote
        label="Available"
        amount={bridge.balance}
        disabled={action.isBusy}
        onMax={setAmountText}
      />
    ) : (
      <BalanceNote label="Available" amount={bridge.balance} />
    ))
  ) : source === "xlm" ? (
    <BalanceNote label="Your XLM" amount={balances?.spareXlm ?? null} />
  ) : (
    <MaxNote label="Available" amount={usdc} disabled={action.isBusy} onMax={setAmountText} />
  );

  let help: string;
  if (chain)
    help =
      "Your USDC first comes to your connected wallet, usually in under 2 minutes, and then becomes cUSDC. Keep this page open until it is done.";
  else if (source === "xlm")
    help =
      "Buys this much USDC with the XLM in your connected wallet, and then turns it into cUSDC. Your wallet asks you to approve each step.";
  else if (usdc === 0n)
    help =
      "Your connected wallet has no USDC on Stellar yet. Select the USDC button above to start with test XLM, or with USDC on another network.";
  else {
    help =
      "cUSDC pays your salaries. Stellar shows the amount that you convert, but not what you hold or pay.";
    if (shieldCredit)
      help += ` Your salary fees take ${formatStroops(shieldCredit)} USDC off the 0.25%.`;
  }

  return (
    <CoinSheet<Source>
      title="What do you have?"
      choices={[
        {
          id: "wallet",
          token: "USDC",
          name: `USDC, ${walletName}`,
          detail: "On Stellar",
          amount: usdc,
        },
        {
          id: "xlm",
          token: "XLM",
          name: "Test XLM",
          detail: "Buys USDC first",
          amount: balances?.spareXlm ?? null,
        },
        ...SOURCE_CHAINS.map(({ domain, name }) => ({
          id: domain,
          token: "USDC" as const,
          networkLogo: NETWORK_LOGOS[domain],
          name: `USDC, ${name}`,
          detail: "From an Ethereum wallet",
          amount: bridge.balances[domain],
        })),
      ]}
      selected={source}
      opener={coinButton}
      onChoose={choose}
      onClose={() => setCoinButton(null)}
    >
      <div className="card">
        <div className="card-strip">
          <span>Convert</span>
          {tabs}
        </div>
        <form className={`card-well ${styles.form}`} onSubmit={submit} noValidate>
          {problem ? (
            <ProblemBanner text={problem} />
          ) : (
            chain && bridge.unread && <ProblemBanner text={bridge.unread} onRetry={bridge.reread} />
          )}
          <TransferLegs
            from={
              <Leg label={source === "xlm" ? "You buy" : "You have"} note={note}>
                <AmountInput
                  {...(source === "xlm" ? { token: "USDC", place: "With test XLM" } : from)}
                  picker={{ open: coinButton !== null, onOpen: setCoinButton }}
                  value={amountText}
                  disabled={action.isBusy}
                  onChange={setAmountText}
                />
              </Leg>
            }
            to={
              <Leg
                label={chain ? "Your company gets at least" : "Your company gets"}
                note={<BalanceNote label="Has" amount={state?.spendable.v ?? null} />}
              >
                <AmountOutput {...COMPANY}>
                  {converted === null ? "…" : formatStroops(converted > 0n ? converted : 0n)}
                </AmountOutput>
              </Leg>
            }
          />
          <ConvertRoute stops={stops} reached={reached} />
          <div className={styles.fee}>
            <span>
              Fee{" "}
              <b className="num">
                {converted === null
                  ? "…"
                  : `${chain ? "up to " : ""}${formatStroops(amount - converted)} USDC`}
              </b>
            </span>
            {chain && connected && (
              <EthereumAccountButton
                connected={connected}
                disabled={action.isBusy}
                onClick={() => setPrompt("open")}
              />
            )}
          </div>
          <p key={source} className={`swap ${styles.help}`}>
            {help}
          </p>
          <div className={styles.buttons}>
            <ActionButton
              type="submit"
              className="btn btn-primary"
              step={action.step}
              isDone={action.isDone}
              doneText="Converted"
              icon={chain && !connected ? Wallet : undefined}
              disabled={
                isBlocked ||
                (source === "wallet" && usdc === null) ||
                (chain !== undefined && bridge.connection.isRestoring)
              }
            >
              {chain && !connected ? "Connect Ethereum wallet" : "Convert to cUSDC"}
            </ActionButton>
          </div>
        </form>
        {prompt && (
          <EthereumPrompt
            connection={bridge.connection}
            open={prompt === "open"}
            onClose={() => setPrompt("closing")}
            onClosed={() => setPrompt(null)}
          />
        )}
      </div>
    </CoinSheet>
  );
}
