"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import styles from "./Dialog.module.css";

type DialogProps = {
  open: boolean;
  size: "medium" | "wide";
  /** The id of the dialog's heading. */
  labelledBy: string;
  onClose: () => void;
  /** Called once the closing animation has ended; remove the dialog then, not before. */
  onClosed: () => void;
  children: React.ReactNode;
};

/** A modal pop-up, or a sheet along the bottom edge on a phone, that fades in and out. */
export function Dialog({ open, size, labelledBy, onClose, onClosed, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const closed = useEffectEvent(onClosed);

  /** Focus goes to the dialog itself, not its first button (the close button), so its title is read out first. */
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      dialog.showModal();
      dialog.focus();
      return;
    }
    dialog.close();
    let isReopened = false;
    /** An animation that is cancelled also counts as over: hiding the dialog can cancel the last frame of its fade. */
    void Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished)).then(
      () => {
        if (!isReopened) closed();
      },
    );
    return () => {
      isReopened = true;
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`scroll ${styles.dialog}`}
      data-size={size}
      tabIndex={-1}
      aria-labelledby={labelledBy}
      /** Arrives late in a hidden tab, such as behind a wallet's own window, when the dialog can be open again. */
      onClose={(event) => !event.currentTarget.open && onClose()}
    >
      {children}
    </dialog>
  );
}
