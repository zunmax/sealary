"use client";

import { CompanyGate } from "@/components/payroll/CompanyGate";
import { CompanyGas } from "./CompanyGas";

export function GasView() {
  return (
    <CompanyGate>
      <CompanyGas />
    </CompanyGate>
  );
}
