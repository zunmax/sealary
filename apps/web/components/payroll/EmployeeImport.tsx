"use client";

import { useId, useRef, useState } from "react";
import { FileCsv, UsersThree, WarningCircle } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { ListFrame } from "@/components/ui/ListFrame";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { saveEmployees } from "@/lib/employees";
import { useReadyCompany } from "@/lib/stellar/company";
import { hasProblem, readEmployees, type CsvResult } from "@/lib/stellar/employee-csv";
import { useAction } from "@/lib/stellar/use-action";
import { ImportRow } from "./ImportRow";
import styles from "./EmployeeImport.module.css";

const MAX_FILE_BYTES = 1_000_000;

/** A dialog over the roster that adds everyone in a CSV file in one transaction, once every row of the file is right. */
export function EmployeeImport({ onClose }: { onClose: () => void }) {
  const company = useReadyCompany();
  const action = useAction(company.refresh);
  const titleId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<CsvResult | null>(null);
  const [isOver, setIsOver] = useState(false);
  const rows = result?.rows ?? [];
  const toFix = rows.filter(hasProblem).length;
  const isReady = rows.length > 0 && toFix === 0;

  const read = async (file: File | undefined) => {
    action.clearError();
    if (!file) return;
    setResult(
      file.size > MAX_FILE_BYTES
        ? { rows: [], problem: "The file is larger than 1 MB." }
        : readEmployees(await file.arrayBuffer(), company),
    );
    dialogRef.current?.focus();
  };

  const add = () =>
    action
      .run((progress) =>
        saveEmployees(
          company,
          rows.map((row) => ({ id: row.address, info: row.info })),
          progress,
        ),
      )
      /** The ref is empty once a form has taken the place of this dialog, and `onClose` would close that one. */
      .then((isDone) => isDone && dialogRef.current && onClose());

  let title = "Import employees";
  if (result?.problem) title = "Choose another file";
  else if (toFix > 0) title = toFix === 1 ? "1 row to correct" : `${toFix} rows to correct`;
  else if (isReady)
    title = rows.length === 1 ? "1 employee found" : `${rows.length} employees found`;

  return (
    <section
      ref={dialogRef}
      className={styles.dialog}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(event) => event.key === "Escape" && !action.isBusy && onClose()}
    >
      <h3 id={titleId} key={title} className={`swap ${styles.title}`}>
        {title}
      </h3>
      {action.error && <ProblemBanner text={action.error} />}
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          /** Cleared, so the same file can be chosen again once it is corrected. */
          event.currentTarget.value = "";
          void read(file);
        }}
      />
      {rows.length === 0 ? (
        <button
          type="button"
          className={styles.zone}
          data-over={isOver || undefined}
          autoFocus
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setIsOver(true);
          }}
          onDragLeave={() => setIsOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsOver(false);
            void read(event.dataTransfer.files[0]);
          }}
        >
          <Icon icon={result?.problem ? WarningCircle : FileCsv} size={34} />
          Choose or drop a CSV file
          <small key={result?.problem} data-problem={result?.problem ? "" : undefined}>
            {result?.problem ??
              "Start it with a row of column names: name, role, salary, address. The address is the employee's Stellar wallet."}
          </small>
        </button>
      ) : (
        <ListFrame
          rows={3.5}
          rowHeight={76}
          count={rows.length}
          emptyIcon={UsersThree}
          emptyText="No employees in the file"
          label="Employees in the file"
          className={styles.found}
        >
          {rows.map((row, index) => (
            <ImportRow key={index} row={row} index={index} />
          ))}
        </ListFrame>
      )}
      {isReady && (
        <p className={styles.compare}>
          Compare each address with the one the employee gave you themselves. Their salary goes to
          the owner of that wallet.
        </p>
      )}
      <div className={styles.buttons}>
        <button type="button" className="btn" disabled={action.isBusy} onClick={onClose}>
          Cancel
        </button>
        {result && !isReady ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => inputRef.current?.click()}
          >
            Choose another
          </button>
        ) : (
          <ActionButton
            className="btn btn-primary"
            step={action.step}
            disabled={!isReady || action.isBusy}
            onClick={add}
          >
            {isReady ? `Add ${rows.length} to payroll` : "Add to payroll"}
          </ActionButton>
        )}
      </div>
    </section>
  );
}
