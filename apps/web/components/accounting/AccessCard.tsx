"use client";

import { useState } from "react";
import { Fingerprint } from "@phosphor-icons/react/ssr";
import { accessCheckNumber, accessKeysFromRoot, encodeAccessCode } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { CopyButton } from "@/components/ui/CopyButton";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { isAccountAddress } from "@/lib/stellar/address";
import { useSecrets } from "@/lib/stellar/session";
import styles from "./AccessCard.module.css";

/** Shows this wallet's access code, and opens a ledger someone shared with it. Needs unlocked keys. */
export function AccessCard({
  onOpen,
  isOpening,
}: {
  onOpen: (owner: string) => void;
  isOpening: boolean;
}) {
  const secrets = useSecrets();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const own = encodeAccessCode(accessKeysFromRoot(secrets.accountRoot));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const owner = text.trim();
    if (!isAccountAddress(owner))
      return setError(
        "Enter the Sealary account address of the company or person who shared their ledger. It starts with C.",
      );
    if (owner === secrets.address)
      return setError(
        "This is your own account. Enter the account of the company or person who shared their ledger.",
      );
    setError("");
    onOpen(owner);
  };

  return (
    <div className="card">
      <div className="card-strip">Access code</div>
      <div className="card-well">
        {error && <ProblemBanner text={error} />}
        <div className={styles.share}>
          <span className={styles.icon}>
            <Icon icon={Fingerprint} size={18} />
          </span>
          <p>
            Send this code to whoever wants to share their ledger with you. Then tell them your
            check number in a call, so that they know nobody swapped the code.
          </p>
        </div>
        <p className={styles.check}>
          Your check number <b className="num">{accessCheckNumber(own)}</b>
        </p>
        <CopyButton className="btn" text={own} label="Copy your access code">
          Copy access code
        </CopyButton>
        <form className={styles.form} onSubmit={submit} noValidate>
          <label className="field">
            Their Sealary account address
            <input
              className="input num"
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              maxLength={56}
            />
          </label>
          <ActionButton
            type="submit"
            className="btn btn-primary"
            step={isOpening ? "Loading the ledger" : null}
          >
            View shared ledger
          </ActionButton>
        </form>
      </div>
    </div>
  );
}
