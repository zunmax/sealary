"use client";

import { useState } from "react";
import { Wallet, X } from "@phosphor-icons/react/ssr";
import { SealMark } from "@/components/shell/SealMark";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { WalletPicker } from "@/components/ui/WalletPicker";
import type { EthereumConnection } from "@/lib/ethereum-wallets";
import { useAction } from "@/lib/stellar/use-action";

const TITLE_ID = "ethereum-wallet-title";

type EthereumPromptProps = {
  connection: EthereumConnection;
  open: boolean;
  onClose: () => void;
  onClosed: () => void;
};

/** The pop-up that connects, changes or disconnects the Ethereum wallet. */
export function EthereumPrompt({ connection, open, onClose, onClosed }: EthereumPromptProps) {
  const { wallets, connected, connect, disconnect } = connection;
  const [pending, setPending] = useState<string | null>(null);
  const action = useAction();

  const choose = (id: string) => {
    setPending(id);
    void action
      .run(() => connect(id))
      .then((isDone) => {
        setPending(null);
        if (isDone) onClose();
      });
  };

  const leave = () => {
    disconnect();
    onClose();
  };

  return (
    <Dialog open={open} size="wide" labelledBy={TITLE_ID} onClose={onClose} onClosed={onClosed}>
      <WalletPicker
        titleId={TITLE_ID}
        title="Ethereum wallet"
        actions={
          <>
            {connected && (
              <button type="button" className="btn btn-quiet btn-sm" onClick={leave}>
                Disconnect
              </button>
            )}
            <button
              type="button"
              className="btn btn-quiet btn-icon"
              aria-label="Close"
              onClick={onClose}
            >
              <Icon icon={X} />
            </button>
          </>
        }
        wallets={wallets}
        empty={
          <>
            <Icon icon={Wallet} size={28} />
            <span>No Ethereum wallet found</span>
            <span>
              Install{" "}
              <a href="https://metamask.io/download" target="_blank" rel="noopener noreferrer">
                MetaMask
              </a>{" "}
              or{" "}
              <a href="https://rabby.io" target="_blank" rel="noopener noreferrer">
                Rabby
              </a>
              , then reload this page.
            </span>
          </>
        }
        placeholder={<SealMark />}
        pending={pending}
        connected={connected?.wallet.id}
        error={action.error}
        onChoose={choose}
      />
    </Dialog>
  );
}
