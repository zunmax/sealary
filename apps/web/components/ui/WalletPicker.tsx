"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowUpRight } from "@phosphor-icons/react/ssr";
import { Icon } from "./Icon";
import type { PickerWallet } from "./picker-wallet";
import { ProblemBanner } from "./ProblemBanner";
import styles from "./WalletPicker.module.css";
import { WalletStage } from "./WalletStage";

type WalletPickerProps = {
  titleId: string;
  title: string;
  /** Buttons in the top right corner. */
  actions: React.ReactNode;
  wallets: PickerWallet[];
  /** What to show in place of an empty list, and in place of a logo beside it. */
  empty: React.ReactNode;
  placeholder: React.ReactNode;
  /** The wallet whose own window is asking now. */
  pending: string | null;
  connected?: string;
  error: string | null;
  onChoose: (id: string) => void;
};

/** The wallets a person can connect, as the content of a `Dialog`: a list, and a stage that shows the wallet under the
pointer or the keyboard focus. */
export function WalletPicker({
  titleId,
  title,
  actions,
  wallets,
  empty,
  placeholder,
  pending,
  connected,
  error,
  onChoose,
}: WalletPickerProps) {
  const [pointed, setPointed] = useState<string | null>(null);
  const shownId = pending ?? pointed ?? connected;
  const shown = wallets.find((wallet) => wallet.id === shownId) ?? wallets[0];

  /** A screen reader presses a row without pointing at it; the stage stays on the wallet after its answer either way. */
  const choose = (id: string) => {
    setPointed(id);
    onChoose(id);
  };

  return (
    <div className={styles.picker}>
      <h2 id={titleId}>{title}</h2>
      <div className={styles.side}>
        {error && (
          <div className={styles.problem}>
            <ProblemBanner text={error} />
          </div>
        )}
        {wallets.length === 0 ? (
          <div className={styles.empty}>{empty}</div>
        ) : (
          <ul className={`scroll ${styles.list}`}>
            {wallets.map((wallet) => {
              const label = (
                <>
                  <Image src={wallet.icon} alt="" width={26} height={26} unoptimized />
                  <span className={styles.name}>{wallet.name}</span>
                </>
              );
              const point = () => setPointed(wallet.id);
              return (
                /** Listens on the row, because a disabled button reports no pointer. */
                <li
                  key={wallet.id}
                  data-shown={wallet === shown || undefined}
                  onPointerEnter={point}
                  onFocus={point}
                >
                  {wallet.installUrl ? (
                    <a
                      className={styles.wallet}
                      href={wallet.installUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {label}
                      <span className="sr-only">Not installed</span>
                      <Icon icon={ArrowUpRight} size={14} />
                    </a>
                  ) : (
                    <button
                      type="button"
                      className={styles.wallet}
                      disabled={pending !== null}
                      onClick={() => choose(wallet.id)}
                    >
                      {label}
                      <span className="sr-only">
                        {wallet.id === connected ? "Connected" : "Installed"}
                      </span>
                      <span className={styles.dot} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className={styles.showcase}>
        <WalletStage
          wallet={shown}
          placeholder={placeholder}
          isPending={shown !== undefined && shown.id === pending}
          isConnected={shown !== undefined && shown.id === connected}
          isLocked={pending !== null}
          onChoose={choose}
        />
      </div>
      <div className={styles.actions}>{actions}</div>
    </div>
  );
}
