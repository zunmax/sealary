"use client";

import { useState } from "react";
import { ArrowRight, Buildings } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { companyName, createCompany } from "@/lib/employees";
import { useReadyCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import styles from "./CompanySetup.module.css";

/** Diameters, in pixels, of the rings drawn around the form. */
const RING_SIZES = [340, 560, 800, 1060, 1340];

/** Names the company and creates its payroll contract, or finishes a setup that stopped halfway. */
export function CompanySetup() {
  const session = useReadySession();
  const company = useReadyCompany();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const action = useAction(company.refresh);
  const hasName = company.name !== null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const checked = companyName(name);
    if (!hasName && checked === null)
      return setNameError("Enter a company name of 1 to 64 characters.");
    setNameError(null);
    void action.run((progress) => createCompany({ session, company }, checked, progress));
  };

  return (
    <form className={styles.setup} onSubmit={submit} noValidate>
      {RING_SIZES.map((size, index) => (
        <span
          key={size}
          className={styles.ring}
          style={{ "--size": `${size}px`, "--index": index } as React.CSSProperties}
        />
      ))}
      {action.error && <ProblemBanner text={action.error} />}
      <h2>{hasName ? `Finish setting up ${company.name}` : "Set up your company payroll"}</h2>
      <div className={styles.bar}>
        <Icon icon={Buildings} size={25} />
        {hasName ? (
          <strong>{company.name}</strong>
        ) : (
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={64}
            autoComplete="organization"
            placeholder="Company name"
            aria-label="Company name"
            aria-invalid={nameError !== null}
            aria-describedby="company-setup-error"
          />
        )}
        <ActionButton
          type="submit"
          className={`btn ${styles.submit}`}
          step={action.step}
          icon={ArrowRight}
        >
          Create payroll
        </ActionButton>
      </div>
      <span id="company-setup-error" className="field-error" role="alert">
        {nameError}
      </span>
      <p>
        Create your payroll contract on Stellar testnet. The company&apos;s gas balance pays the
        network fee, and your wallet is asked for XLM only when it runs low.
      </p>
    </form>
  );
}
