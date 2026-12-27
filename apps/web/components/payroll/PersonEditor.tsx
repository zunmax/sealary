"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PersonInfo } from "@sealary/sdk";
import { ActionButton } from "@/components/ui/ActionButton";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { editEmployee, saveEmployees } from "@/lib/employees";
import { plainStroops } from "@/lib/format";
import type { Progress } from "@/lib/payroll-run";
import { useReadyCompany, type Company } from "@/lib/stellar/company";
import { checkDetails, payAddressError, type DetailErrors } from "@/lib/stellar/person-check";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import styles from "./PersonEditor.module.css";

type Errors = DetailErrors & { address?: string };

/** Reads the form: the details, the wallet of someone new, and what to correct. */
function validate(
  form: FormData,
  isNew: boolean,
  company: Company,
): { errors: Errors; info: PersonInfo; address: string } {
  const text = (field: string) => String(form.get(field) ?? "");
  const address = text("address").trim();
  const { errors, info } = checkDetails({
    name: text("name"),
    role: text("role"),
    salary: text("salary"),
    account: text("account"),
  });
  return {
    errors: { ...errors, address: isNew ? payAddressError(address, company) : undefined },
    info,
    address,
  };
}

/** Adds someone to the payroll, or edits `person`, inside the roster card. Each new `focus` count above zero moves the
cursor to the name; without `onCancel` the form stays open, as it does on an empty roster. */
export function PersonEditor({
  person,
  focus,
  onDone,
  onCancel,
}: {
  person: string | null;
  focus: number;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const session = useReadySession();
  const company = useReadyCompany();
  /** Kept as the form was filled with it, since the company is read again while the form is open. */
  const [info] = useState(person ? company.people[person] : undefined);
  const [errors, setErrors] = useState<Errors>({});
  const action = useAction(company.refresh);
  const nameRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (focus > 0) nameRef.current?.focus();
  }, [focus]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const {
      errors: found,
      info: typed,
      address,
    } = validate(new FormData(event.currentTarget), !person, company);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    const save = (progress: Progress) =>
      person && info
        ? editEmployee({ session, company }, person, info, typed, progress)
        : saveEmployees(company, [{ id: address, info: typed }], progress);
    /** The ref is empty once another form has taken the place of this one, and `onDone` would close that one. */
    void action.run(save).then((isDone) => isDone && nameRef.current && onDone());
  };

  const cancelOnEscape = (event: React.KeyboardEvent) => {
    if (event.key === "Escape" && onCancel && !action.isBusy) onCancel();
  };

  return (
    <form
      className={styles.editor}
      onSubmit={submit}
      onKeyDown={cancelOnEscape}
      noValidate
      aria-labelledby={titleId}
    >
      <fieldset className={styles.fields} disabled={action.isBusy}>
        <h3 id={titleId} className={styles.title}>
          {info ? `Edit ${info.name}` : "New employee"}
        </h3>
        {action.error && <ProblemBanner text={action.error} />}
        <div className={styles.details}>
          <label className="field">
            Name
            <input
              ref={nameRef}
              className="input"
              name="name"
              defaultValue={info?.name}
              autoComplete="off"
              maxLength={60}
              aria-invalid={!!errors.name}
            />
            <span className="field-error">{errors.name}</span>
          </label>
          <label className="field">
            Role
            <input
              className="input"
              name="role"
              defaultValue={info?.role}
              autoComplete="off"
              maxLength={60}
            />
            <span className="field-error" />
          </label>
          {person ? (
            <div className="field">
              Stellar wallet address
              <span className={`num ${styles.fixed}`}>{person}</span>
              <span className="field-error" />
            </div>
          ) : (
            <label className="field">
              Stellar wallet address
              <input
                className="input num"
                name="address"
                autoComplete="off"
                spellCheck={false}
                maxLength={56}
                aria-invalid={!!errors.address}
              />
              <span className="field-error">{errors.address}</span>
            </label>
          )}
          <label className="field">
            <span>
              Monthly salary<span className="sr-only"> in cUSDC</span>
            </span>
            <span className={`input ${styles.unit}`}>
              <input
                className="num"
                name="salary"
                defaultValue={info ? plainStroops(info.salary) : undefined}
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={!!errors.salary}
              />
              <span aria-hidden="true">cUSDC</span>
            </span>
            <span className="field-error">{errors.salary}</span>
          </label>
          <label className={`field ${styles.account}`}>
            Private address, only for payments that an agent makes (optional)
            <input
              className="input num"
              name="account"
              defaultValue={info?.account ?? undefined}
              autoComplete="off"
              spellCheck={false}
              maxLength={56}
              aria-invalid={!!errors.account}
            />
            <span className="field-error">{errors.account}</span>
          </label>
        </div>

        <div className={styles.foot}>
          {onCancel && (
            <button type="button" className="btn btn-quiet" onClick={onCancel}>
              Cancel
            </button>
          )}
          <ActionButton
            type="submit"
            className="btn btn-primary"
            step={action.step}
            isDone={action.isDone}
          >
            {person ? "Save" : "Add to payroll"}
          </ActionButton>
        </div>
      </fieldset>
    </form>
  );
}
