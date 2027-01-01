"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  DownloadSimple,
  Eye,
  EyeSlash,
  PencilSimple,
  Plus,
  Trash,
  UploadSimple,
  UsersThree,
} from "@phosphor-icons/react/ssr";
import { CopyButton } from "@/components/ui/CopyButton";
import { Icon } from "@/components/ui/Icon";
import { ListFrame } from "@/components/ui/ListFrame";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { downloadCsv } from "@/lib/download-csv";
import { isDueInRun, removeEmployees } from "@/lib/employees";
import { formatStroops, initials, shortAddress } from "@/lib/format";
import { keyStatus } from "@/lib/key-state";
import { useReadyCompany } from "@/lib/stellar/company";
import { CSV_TEMPLATE } from "@/lib/stellar/employee-csv";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import { PersonEditor } from "./PersonEditor";
import styles from "./Roster.module.css";

/** With `loading`, only the dialog waits for its code; without it, the whole page would be hidden until then. */
const EmployeeImport = dynamic(
  () => import("./EmployeeImport").then(({ EmployeeImport }) => EmployeeImport),
  { loading: () => null },
);

const HEADINGS = [
  { label: "Employee", span: 2 },
  { label: "Wallet" },
  { label: "Status" },
  { label: "Salary in cUSDC", isEnd: true },
];

/** Everyone on the payroll, from the encrypted directory; the chain keeps no roster. People are added and edited in a form
above the list: + opens it blank, a row's pencil opens it for that person, and an empty roster shows it in place of the
list. The CSV import opens as a dialog over the dimmed list. */
export function Roster() {
  const session = useReadySession();
  const company = useReadyCompany();
  const [isShowingAmounts, setIsShowingAmounts] = useState(false);
  /** The form the person opened: someone's id to edit them, null for someone new, undefined for none. */
  const [form, setForm] = useState<string | null | undefined>(undefined);
  /** Counts openings, so the form takes the cursor each time + or a pencil is pressed. */
  const [opened, setOpened] = useState(0);
  const [isImporting, setIsImporting] = useState(false);
  /** The button that opened the form or the import, which gets the focus back. */
  const opener = useRef<HTMLButtonElement>(null);
  const rowAction = useAction(company.refresh);
  const [removing, setRemoving] = useState<string | null>(null);
  /** Whose row asks to confirm the removal, which cannot be undone. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const isEmpty = company.roster.length === 0;
  const isFormOpen = form === null || (form !== undefined && company.people[form] !== undefined);
  const editor = isImporting ? undefined : isFormOpen ? form : isEmpty ? null : undefined;

  const open = (person: string | null, button: HTMLButtonElement) => {
    opener.current = button;
    setIsImporting(false);
    setForm(person);
    setOpened((count) => count + 1);
  };
  const openImport = (button: HTMLButtonElement) => {
    opener.current = button;
    setIsImporting(true);
  };
  const close = () => {
    setIsImporting(false);
    setForm(undefined);
    opener.current?.focus({ preventScroll: true });
  };

  const remove = (person: string) => {
    setConfirming(null);
    setRemoving(person);
    void rowAction
      .run((progress) => removeEmployees({ session, company }, [person], progress))
      .finally(() => setRemoving(null));
  };

  return (
    <div className="card">
      <div className="card-strip">
        <span>
          {company.roster.length} {company.roster.length === 1 ? "employee" : "employees"}
        </span>
        <div className={styles.actions}>
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            aria-label="Show salaries"
            aria-pressed={isShowingAmounts}
            onClick={() => setIsShowingAmounts((isShowing) => !isShowing)}
          >
            <Icon icon={isShowingAmounts ? EyeSlash : Eye} size={16} />
            <span className={styles.actionText}>
              {isShowingAmounts ? "Hide salaries" : "Show salaries"}
            </span>
          </button>
          <button
            type="button"
            className="btn btn-quiet btn-sm btn-icon"
            aria-label="Download the CSV template"
            title="Download CSV template"
            onClick={() => downloadCsv("employees.csv", CSV_TEMPLATE)}
          >
            <Icon icon={DownloadSimple} size={16} />
          </button>
          <button
            type="button"
            className="btn btn-quiet btn-sm btn-icon"
            aria-label="Import employees from a CSV file"
            title="Import CSV"
            aria-pressed={isImporting}
            onClick={(event) => openImport(event.currentTarget)}
          >
            <Icon icon={UploadSimple} size={16} />
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm btn-icon"
            aria-label="Add employee"
            title="Add employee"
            onClick={(event) => open(null, event.currentTarget)}
          >
            <Icon icon={Plus} size={16} />
          </button>
        </div>
      </div>
      <div className={`card-well ${styles.roster}`}>
        {rowAction.error && <ProblemBanner text={rowAction.error} />}
        {editor !== undefined && (
          <PersonEditor
            key={editor ?? "new"}
            person={editor}
            focus={opened}
            onDone={close}
            onCancel={isEmpty ? undefined : close}
          />
        )}
        <div className={styles.stack} data-importing={isImporting || undefined}>
          {!isEmpty && (
            <div className={styles.under} inert={isImporting}>
              <ListFrame
                rows={8.5}
                count={company.roster.length}
                emptyIcon={UsersThree}
                emptyText="No employees yet"
                label="Employees on the payroll"
                headings={HEADINGS}
                className={styles.people}
              >
                {company.roster.map((person) => {
                  const info = company.person(person);
                  const state = keyStatus(company.keyState(person));
                  return (
                    <li
                      key={person}
                      className={styles.row}
                      data-editing={editor === person || undefined}
                      data-removing={removing === person || undefined}
                    >
                      <span className={styles.avatar}>{initials(info.name)}</span>
                      <span className={styles.who}>
                        <b>{info.name}</b>
                        <span>{info.role}</span>
                      </span>
                      <span className={styles.address}>
                        <span className="num">{shortAddress(person)}</span>
                        <CopyButton text={person} label={`Copy ${info.name}'s address`} />
                      </span>
                      <span
                        key={state.text}
                        className={`swap ${state.isGood ? "chip chip-good" : "chip chip-plain"}`}
                      >
                        {state.text}
                      </span>
                      <span className={`num ${styles.salary}`} key={String(isShowingAmounts)}>
                        {isShowingAmounts ? formatStroops(info.salary) : "••••••"}
                      </span>
                      <span className={styles.rowActions}>
                        {/** Remove appears under the pointer, so the second click of a double click is ignored. */}
                        {confirming === person ? (
                          <button
                            type="button"
                            className={`btn btn-sm ${styles.confirm}`}
                            aria-label={`Confirm removing ${info.name}`}
                            autoFocus
                            onBlur={() => setConfirming(null)}
                            onKeyDown={(event) => event.key === "Escape" && setConfirming(null)}
                            onClick={(event) => event.detail <= 1 && remove(person)}
                          >
                            Remove
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-quiet btn-icon btn-sm"
                              aria-label={`Edit ${info.name}`}
                              aria-pressed={editor === person}
                              onClick={(event) => open(person, event.currentTarget)}
                            >
                              <Icon icon={PencilSimple} size={16} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-quiet btn-icon btn-sm"
                              aria-label={`Remove ${info.name}`}
                              title={
                                isDueInRun(company, person)
                                  ? "Not paid in the open run yet"
                                  : undefined
                              }
                              disabled={rowAction.isBusy || isDueInRun(company, person)}
                              aria-busy={removing === person}
                              onClick={() => setConfirming(person)}
                            >
                              <Icon icon={Trash} size={16} />
                            </button>
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ListFrame>
            </div>
          )}
          {isImporting && <EmployeeImport onClose={close} />}
        </div>
      </div>
    </div>
  );
}
