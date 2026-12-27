import Image from "next/image";
import { ArrowUpRight } from "@phosphor-icons/react/ssr";
import { ActionButton } from "./ActionButton";
import { DotRipples } from "./DotRipples";
import { Icon } from "./Icon";
import type { PickerWallet } from "./picker-wallet";
import styles from "./WalletStage.module.css";

/** How far down the stage the logo stands, from 0 to 1; the rings of dots run out from there. */
const CENTRE = 0.4;

type WalletStageProps = {
  /** `undefined` while there is no wallet to show; `placeholder` stands in its place. */
  wallet: PickerWallet | undefined;
  placeholder: React.ReactNode;
  isPending: boolean;
  isConnected: boolean;
  /** True while any wallet's own window is asking. */
  isLocked: boolean;
  onChoose: (id: string) => void;
};

/** One wallet's logo on a panel of dots, with its name and what can be done with it. */
export function WalletStage({
  wallet,
  placeholder,
  isPending,
  isConnected,
  isLocked,
  onChoose,
}: WalletStageProps) {
  return (
    <div
      className={styles.stage}
      style={{ "--centre": `${CENTRE * 100}%` } as React.CSSProperties}
      data-pending={isPending || undefined}
    >
      <DotRipples centre={CENTRE} source={wallet?.id} isActive={isPending} />
      <div key={wallet?.id} className={`card ${styles.tile}`}>
        {wallet ? (
          <Image src={wallet.icon} alt="" width={64} height={64} unoptimized />
        ) : (
          placeholder
        )}
      </div>
      {wallet && (
        <>
          <b className={styles.name}>{wallet.name}</b>
          {wallet.installUrl ? (
            <a
              className={`btn ${styles.action}`}
              href={wallet.installUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Install
              <Icon icon={ArrowUpRight} size={16} />
            </a>
          ) : isConnected && !isPending ? (
            <span className="chip chip-good">Connected</span>
          ) : (
            <ActionButton
              className={`btn btn-primary ${styles.action}`}
              step={isPending ? "Check your wallet" : null}
              disabled={isLocked}
              onClick={() => onChoose(wallet.id)}
            >
              Connect
            </ActionButton>
          )}
        </>
      )}
    </div>
  );
}
