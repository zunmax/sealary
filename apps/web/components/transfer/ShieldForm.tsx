"use client";

import { useState } from "react";
import { EyeSlash } from "@phosphor-icons/react/ssr";
import { DEPLOYMENT, depositFee, relayedUnshieldFee } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { privateUsdc, sendable } from "@/lib/balances";
import { formatStroops, parseUsdc } from "@/lib/format";
import { GAS_MISSING, hasGas } from "@/lib/gas-balance";
import type { FeePayer } from "@/lib/stellar/relayer";
import { useReadySession } from "@/lib/stellar/session";
import type { useAction } from "@/lib/stellar/use-action";
import { useFeePayer } from "@/lib/stellar/use-fee-payer";
import { NotSpendableYet, shield, unshield } from "@/lib/wallet-actions";
import { AmountInput } from "./AmountInput";
import { AmountOutput } from "./AmountOutput";
import { FeePicker } from "./FeePicker";
import { Leg } from "./Leg";
import { MaxNote } from "./MaxNote";
import { TransferLegs } from "./TransferLegs";
import styles from "./TransferLegs.module.css";

/** A company's pages say "convert" for what an employee's call shielding and unshielding. */
const DIRECTIONS = {
  Shield: {
    label: "You shield",
    verb: "Shield",
    /** Never shown, because the wallet asks its owner to approve. */
    confirm: "Shield",
    doneText: "Shielded",
  },
  Unshield: {
    label: "You unshield",
    verb: "Unshield",
    confirm: "Confirm unshield",
    doneText: "Unshielded",
  },
  "Convert back": {
    label: "Your company has",
    verb: "Convert to USDC",
    confirm: "Confirm",
    doneText: "Converted",
  },
} as const;

/** What an employee gives away. Nothing on Stellar connects their wallet to their Sealary account until money moves between
the two, while a company's wallet is known to be its own. */
const SEEN_ON_STELLAR = {
  Shield:
    "Stellar shows the amount you shield, and that your connected wallet belongs to your Sealary account.",
  Unshield:
    "Stellar shows the amount you unshield, so take out only what you need, in an amount different from your salary.",
} as const;

/** A checked unshielding, waiting to be confirmed. */
type Order = { amount: bigint; payer: FeePayer };

const relayerFee = ({ amount, payer }: Order) =>
  payer === "relayer" ? relayedUnshieldFee(amount) : 0n;

type ShieldFormProps = {
  direction: keyof typeof DIRECTIONS;
  /** What the person's own account is called. */
  accountName: string;
  action: ReturnType<typeof useAction>;
  /** True while another action moves the same balances. */
  isBlocked: boolean;
  /** Choose the direction; shown beside the title. */
  tabs: React.ReactNode;
};

/** Shields public USDC of the connected wallet into private cUSDC, or unshields it. The account keeps unshielded USDC
until it is sent on. */
export function ShieldForm({ direction, accountName, action, isBlocked, tabs }: ShieldFormProps) {
  const session = useReadySession();
  const { wallet, account, balances, feeBalance, shieldCredit } = session;
  const { label, verb, confirm, doneText } = DIRECTIONS[direction];
  const [amountText, setAmountText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  /** A Sealary account signs in this browser with no wallet request, so unshielding is confirmed here first. */
  const [confirming, setConfirming] = useState<Order | null>(null);
  const isLocked = action.isBusy || confirming !== null;
  const isShielding = direction === "Shield";
  const fee = useFeePayer({ hasGas: hasGas(feeBalance), canRelay: !isShielding });
  const { payer } = fee;
  const publicPlace = isShielding ? (wallet?.name ?? "Your wallet") : accountName;
  const publicSide = { token: "USDC", place: publicPlace } as const;
  const privateSide = { token: "cUSDC", place: accountName } as const;
  const available = isShielding ? (balances?.usdc ?? null) : sendable(privateUsdc(session), payer);
  const typed = parseUsdc(amountText) ?? 0n;
  const shieldFee = depositFee(DEPLOYMENT, typed, shieldCredit ?? 0n);
  const received = typed - (isShielding ? shieldFee : relayerFee({ amount: typed, payer }));
  const problem = formError ?? action.error;
  const shieldHelp = account
    ? "Turns public USDC of your connected wallet into private cUSDC in your account."
    : "Your Sealary account is created with your first salary. Add that first, then you can shield USDC of your own.";
  const help = isShielding
    ? shieldHelp
    : "Turns cUSDC back into public USDC, which stays in your account. Select Send to move it to any address.";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (confirming) return move(confirming);
    if (available === null) return;
    action.clearError();
    const amount = parseUsdc(amountText);
    if (amount === null) return setFormError("Enter an amount above zero, with up to 7 decimals.");
    if (amount > available) {
      return setFormError(
        isShielding
          ? `Your connected wallet has ${formatStroops(available)} USDC. Select Buy or Bridge under Your money to get more.`
          : `You can use up to ${formatStroops(available)} cUSDC.`,
      );
    }
    const order = { amount, payer };
    if (!isShielding && amount <= relayerFee(order))
      return setFormError(
        `Enter more than the relayer's fee of ${formatStroops(relayerFee(order))} USDC.`,
      );
    if (!isShielding && fee.isGasMissing) return setFormError(GAS_MISSING);
    setFormError(null);
    if (!isShielding) return setConfirming(order);
    move(order);
  };

  const move = (order: Order) => {
    setConfirming(null);
    void action.run(async (progress) => {
      if (isShielding)
        await shield(session, "employee", order.amount, progress).catch((e: unknown) => {
          if (e instanceof NotSpendableYet) setAmountText("");
          throw e;
        });
      else await unshield(session, order.amount, order.payer, progress);
      setAmountText("");
    });
  };

  return (
    <div className="card">
      <div className="card-strip">
        <span>Convert</span>
        {tabs}
      </div>
      <form className={`card-well ${styles.form}`} onSubmit={submit} noValidate>
        {problem && <ProblemBanner text={problem} />}
        <TransferLegs
          from={
            <Leg
              label={label}
              note={
                <MaxNote
                  label="Available"
                  amount={available}
                  disabled={isLocked}
                  onMax={setAmountText}
                />
              }
            >
              <AmountInput
                {...(isShielding ? publicSide : privateSide)}
                value={amountText}
                disabled={isLocked}
                onChange={setAmountText}
              />
            </Leg>
          }
          to={
            <Leg label="You receive" note={null}>
              <AmountOutput {...(isShielding ? privateSide : publicSide)}>
                {formatStroops(received > 0n ? received : 0n)}
              </AmountOutput>
            </Leg>
          }
        />
        {isShielding ? (
          <div className={styles.fee}>
            <span>
              Fee <b className="num">{formatStroops(shieldFee)} USDC</b>
            </span>
          </div>
        ) : (
          <FeePicker
            choice={fee}
            relayerFee={relayedUnshieldFee(typed)}
            token="USDC"
            disabled={isLocked}
          />
        )}
        {direction !== "Convert back" && (
          <div className="warn-note" role="note">
            <Icon icon={EyeSlash} size={18} />
            <span>{SEEN_ON_STELLAR[direction]}</span>
          </div>
        )}
        <p
          key={String(confirming !== null)}
          className={`swap ${styles.help}`}
          role={confirming ? "status" : undefined}
        >
          {confirming
            ? `${formatStroops(confirming.amount)} cUSDC becomes ${formatStroops(confirming.amount - relayerFee(confirming))} public USDC in your account, where anyone can see it.${confirming.payer === "relayer" ? ` The relayer keeps ${formatStroops(relayerFee(confirming))} USDC.` : ""}`
            : help}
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
            doneText={doneText}
            disabled={isBlocked || available === null || !account}
            onClick={(event) => event.detail > 1 && event.preventDefault()}
          >
            {confirming ? confirm : verb}
          </ActionButton>
        </div>
      </form>
    </div>
  );
}
