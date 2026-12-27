"use client";

import { CompanyGate } from "./CompanyGate";
import { OldSalaries } from "./OldSalaries";
import { PayRuns } from "./PayRuns";

export function PayRunsView() {
  return (
    <CompanyGate>
      <PayRuns />
      <OldSalaries />
    </CompanyGate>
  );
}
