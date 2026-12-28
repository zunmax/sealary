"use client";

import { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import { Trash, UsersThree, Warning } from "@phosphor-icons/react/ssr";
import {
  accessCheckNumber,
  decodeAccessCode,
  grantAccess,
  listGrants,
  revokeAccess,
  type AccountSecrets,
  type GrantRecord,
} from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { ListFrame } from "@/components/ui/ListFrame";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { formatDateTime } from "@/lib/format";
import { GAS_NEEDED, hasGas } from "@/lib/gas-balance";
import { sideOf } from "@/lib/nav";
import { useCompany } from "@/lib/stellar/company";
import { explain } from "@/lib/stellar/errors";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import { useLatestRead } from "@/lib/stellar/use-latest-read";
import styles from "./SharingCard.module.css";

/** Who can read this account's ledger: grant with someone's access code, revoke with one click. */
export function SharingCard({ secrets }: { secrets: AccountSecrets }) {
  const { client, actor, feeBalance } = useReadySession();
  const { refresh, openRun } = useCompany();
  /** Only an employer's ledger holds the names and salaries of a payroll. */
  const isEmployer = sideOf(usePathname()) === "employer";
  /** A company's wallet is asked for gas that is missing. */
  const isGasMissing = !isEmployer && !hasGas(feeBalance);
  const [shown, setShown] = useState<{
    address: string;
    grants: GrantRecord[];
    error: string | null;
  } | null>(null);
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const { address } = secrets;
  const read = useCallback(() => listGrants(client, secrets), [client, secrets]);
  const apply = useCallback(
    (grants: GrantRecord[]) => setShown({ address, grants, error: null }),
    [address],
  );
  const fail = useCallback(
    (e: unknown) =>
      setShown((earlier) => ({
        address,
        grants: earlier?.address === address ? earlier.grants : [],
        error: explain(e),
      })),
    [address],
  );
  const readGrants = useLatestRead(read, apply, fail);
  /** Grants and the auditor epoch, re-read after every grant or revoke, even one that failed halfway. */
  const reread = () => Promise.all([readGrants(), refresh()]);
  const action = useAction(reread);
  const rowAction = useAction(reread);

  /** A list read for an earlier account is never shown for the current one. */
  const current = shown && shown.address === address ? shown : null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    rowAction.clearError();
    const name = label.trim();
    if (!decodeAccessCode(code))
      return setFormError("Paste the accountant's access code. It starts with sealary-access-1.");
    if (name.length < 1 || name.length > 40)
      return setFormError("Enter a name of 1 to 40 characters for this accountant.");
    setFormError(null);
    void action.run(async (progress) => {
      progress("Sealing the ledger");
      await grantAccess(client, actor, secrets, code, name);
      setCode("");
      setLabel("");
    });
  };

  const revoke = (grant: GrantRecord) => {
    setFormError(null);
    action.clearError();
    setWithdrawing(grant.code);
    void rowAction
      .run(async (progress) => {
        progress("Revoking");
        await revokeAccess(client, actor, secrets, grant.code);
      })
      .finally(() => setWithdrawing(null));
  };

  const grants = current?.grants ?? [];
  const problem = formError ?? action.error ?? rowAction.error;

  return (
    <div className="card">
      <div className="card-strip">Accountant access</div>
      <div className="card-well">
        {problem ? (
          <ProblemBanner text={problem} />
        ) : (
          current?.error && <ProblemBanner text={current.error} onRetry={readGrants} />
        )}
        <p className={styles.note}>
          An accountant can read every amount{isEmployer && ", name and salary"} until you revoke
          access, but never move money.
        </p>
        {isEmployer && openRun && (
          <p className={styles.note}>
            The salaries of your open payroll run stay readable even after you revoke access. To
            prevent that, cancel the run first and schedule it again afterwards.
          </p>
        )}
        {isGasMissing && (
          <div className="warn-note" role="note">
            <Icon icon={Warning} size={18} />
            <span>{GAS_NEEDED}</span>
          </div>
        )}
        <ListFrame
          rows={3.5}
          count={grants.length}
          isLoading={current === null}
          emptyIcon={UsersThree}
          emptyText={
            current?.error ? "The access list could not be read" : "No accountant has access yet"
          }
          label="Accountants with access"
          className={styles.list}
        >
          {grants.map((grant) => (
            <li key={grant.code}>
              <span className={styles.who}>
                <b>{grant.label}</b>
                <span>Since {formatDateTime(Math.floor(grant.addedAt / 1000))}</span>
              </span>
              <ActionButton
                className="btn btn-quiet btn-sm"
                aria-label={`Revoke access for ${grant.label}`}
                step={withdrawing === grant.code ? rowAction.step : null}
                icon={Trash}
                disabled={rowAction.isBusy || isGasMissing}
                onClick={() => revoke(grant)}
              >
                Revoke
              </ActionButton>
            </li>
          ))}
        </ListFrame>
        <form className={styles.form} onSubmit={submit} noValidate>
          <label className="field">
            Access code from their Shared ledgers page
            <input
              className="input num"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          {decodeAccessCode(code) && (
            <p className={styles.note}>
              Call the accountant and ask for their check number. It has to be{" "}
              <b className={`num ${styles.check}`}>{accessCheckNumber(code)}</b>, or somebody
              swapped the code.
            </p>
          )}
          <label className="field">
            Accountant name
            <input
              className="input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={40}
              autoComplete="off"
            />
          </label>
          <ActionButton
            type="submit"
            className="btn btn-primary"
            step={action.step}
            isDone={action.isDone}
            doneText="Access granted"
            disabled={action.isBusy || !actor || isGasMissing}
          >
            Grant access
          </ActionButton>
        </form>
      </div>
    </div>
  );
}
