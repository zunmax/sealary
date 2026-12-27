"use client";

import { AccountGate } from "@/components/session/AccountGate";
import { ReadyCompany } from "./ReadyCompany";

/** Shows `children` once the employer's payroll contract is deployed and registered; until then, its setup. */
export function CompanyGate({ children }: { children: React.ReactNode }) {
  return (
    <AccountGate>
      <ReadyCompany>{children}</ReadyCompany>
    </AccountGate>
  );
}
