"use client";

import { X } from "@phosphor-icons/react/ssr";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { useAction } from "@/lib/stellar/use-action";
import { WalletList } from "./WalletList";

type WalletDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Called once the closing animation has ended. */
  onClosed: () => void;
};

/** The pop-up that connects a wallet. It can be left at any time, since a wallet whose own window was closed may never
answer. */
export function WalletDialog({ open, onClose, onClosed }: WalletDialogProps) {
  const connectAction = useAction();
  const close = (
    <button type="button" className="btn btn-quiet btn-icon" aria-label="Close" onClick={onClose}>
      <Icon icon={X} />
    </button>
  );

  return (
    <Dialog
      open={open}
      size="wide"
      labelledBy="account-title"
      onClose={onClose}
      onClosed={onClosed}
    >
      <WalletList action={connectAction} close={close} />
    </Dialog>
  );
}
