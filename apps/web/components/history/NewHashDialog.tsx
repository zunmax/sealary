"use client";

import { useState } from "react";
import { X } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { useAction } from "@/lib/stellar/use-action";
import type { PendingTransfer, useTransfers } from "@/lib/stellar/use-transfers";
import styles from "./NewHashDialog.module.css";

const TITLE_ID = "new-hash-title";

type NewHashDialogProps = {
  transfer: PendingTransfer;
  open: boolean;
  follow: ReturnType<typeof useTransfers>["follow"];
  onClose: () => void;
  onClosed: () => void;
};

/** Asks for the hash that `transfer` got when its owner sped it up in the wallet, and follows it under that one. */
export function NewHashDialog({ transfer, open, follow, onClose, onClosed }: NewHashDialogProps) {
  const [text, setText] = useState("");
  const action = useAction();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void action
      .run(async (progress) => {
        progress("Asking Circle");
        await follow(transfer, text);
      })
      .then((isDone) => isDone && onClose());
  };

  return (
    <Dialog open={open} size="medium" labelledBy={TITLE_ID} onClose={onClose} onClosed={onClosed}>
      <form className={styles.body} onSubmit={submit} noValidate>
        <div className={styles.head}>
          <h2 id={TITLE_ID}>Enter the new hash</h2>
          <button
            type="button"
            className="btn btn-quiet btn-icon"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon icon={X} />
          </button>
        </div>
        {action.error && <ProblemBanner text={action.error} />}
        <p className={styles.help}>
          When you speed up a transaction, your wallet sends it again under a new hash. Copy that
          hash, or its link to the explorer, from your wallet and paste it here.
        </p>
        <label className="field">
          New transaction hash
          <input
            className="input num"
            value={text}
            disabled={action.isBusy}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <ActionButton
          type="submit"
          className="btn btn-primary"
          step={action.step}
          disabled={text.trim() === ""}
        >
          Use this hash
        </ActionButton>
      </form>
    </Dialog>
  );
}
