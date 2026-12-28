"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { GasPump, LinkSimple } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import { readFollowedLinks } from "@/lib/followed-link";
import { hasGas } from "@/lib/gas-balance";
import { keyInLink } from "@/lib/salary-link";
import { MAX_ADDED_AT_ONCE, suggestedSalaries } from "@/lib/salary-view";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import type { Salaries } from "@/lib/stellar/use-salaries";
import type { WalletMoves } from "@/lib/stellar/use-wallet-moves";
import { addSalaries } from "@/lib/wallet-actions";
import { GasAddress } from "./GasAddress";
import styles from "./SalaryHelp.module.css";

const WRONG_LINK =
  "This is not a complete salary link. Copy the whole link that your company sent you.";

type SalaryHelpProps = {
  salaries: Salaries;
  moves: Pick<WalletMoves, "adding" | "isMoving">;
};

/** What an employee can do when the relayer does not answer: open their salaries with the link from their company, and add
them with a network fee that their own gas pays. */
export function SalaryHelp({ salaries, moves }: SalaryHelpProps) {
  const session = useReadySession();
  const { waiting, openWith } = salaries;
  const { adding, isMoving } = moves;
  const suggested = suggestedSalaries(salaries.salaries ?? [], waiting);
  const next = suggested.length > 0 ? suggested : waiting.slice(0, MAX_ADDED_AT_ONCE);
  const isGasReady = session.feeBalance !== null && hasGas(session.feeBalance);
  const opening = useAction();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);

  const open = async (text: string) => {
    opening.clearError();
    setLink(text);
    const passed = keyInLink(text);
    setError(passed ? null : WRONG_LINK);
    if (!passed) return;
    const isOpened = await opening.run(async (progress) => {
      progress("Opening your salaries");
      await openWith(passed);
    });
    if (isOpened) setLink("");
  };

  /** Someone who followed a salary link need not paste it. */
  const follow = useEffectEvent((followed: string) => void open(followed));
  useEffect(() => readFollowedLinks((followed) => follow(followed)), []);

  const problem = error ?? opening.error;

  return (
    <section className={`card ${styles.card}`} aria-label="Salary help">
      <div className="card-strip">Salary help</div>
      <div className={`card-well ${styles.ways}`}>
        <form
          className={styles.way}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void open(link);
          }}
        >
          <h3>Open your salaries with a salary link</h3>
          <p>
            Your salaries normally show up here by themselves. If one is missing, ask your company
            for your salary link and paste it here.
          </p>
          <label className="field">
            Salary link from your company
            <input
              className="input"
              value={link}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={problem !== null}
              onChange={(event) => setLink(event.target.value)}
            />
            <span className="field-error">{problem}</span>
          </label>
          <ActionButton
            type="submit"
            className="btn"
            icon={LinkSimple}
            step={opening.step}
            isDone={opening.isDone}
            doneText="Salaries opened"
            disabled={link.trim() === ""}
          >
            Open salaries
          </ActionButton>
        </form>
        <div className={styles.way}>
          <h3>Add a salary with your own gas</h3>
          <p>
            Sealary&apos;s relayer adds your salary for free, so use this only when it does not
            answer. Your connected wallet pays nothing, and a salary that you add this way brings no
            free transactions.
          </p>
          <GasAddress />
          <ActionButton
            className="btn"
            icon={GasPump}
            step={adding.step}
            disabled={waiting.length === 0 || !isGasReady || isMoving}
            onClick={() =>
              void adding.run((progress) => addSalaries(session, next, "gas", progress))
            }
          >
            {waiting.length === 0
              ? "No salary to add"
              : isGasReady
                ? "Add with my gas"
                : "Send XLM to your gas first"}
          </ActionButton>
        </div>
      </div>
    </section>
  );
}
