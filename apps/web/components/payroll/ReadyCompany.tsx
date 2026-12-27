"use client";

import { GateCard } from "@/components/session/GateCard";
import { ReadProblem } from "@/components/session/ReadProblem";
import { RetryButton } from "@/components/ui/RetryButton";
import { useCompany } from "@/lib/stellar/company";
import { CompanySetup } from "./CompanySetup";

/** The company's part of the gate, for an account that is already unlocked. */
export function ReadyCompany({ children }: { children: React.ReactNode }) {
  const company = useCompany();
  if (company.isDeployed === undefined) {
    return company.error ? (
      <GateCard title="Could not read your payroll contract" text={company.error}>
        <RetryButton className="btn btn-primary" onRetry={company.refresh} />
      </GateCard>
    ) : (
      <GateCard
        title="Reading your payroll contract"
        text="Loading the company payroll from Stellar testnet."
        isBusy
      />
    );
  }
  if (!company.isDeployed || !company.isRegistered) return <CompanySetup />;
  return (
    <>
      <ReadProblem error={company.error} onRetry={company.refresh} />
      {children}
    </>
  );
}
