import type { Metadata } from "next";
import { CompanyGate } from "@/components/payroll/CompanyGate";
import { Roster } from "@/components/payroll/Roster";
import { SalaryLinks } from "@/components/payroll/SalaryLinks";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Employees" };

export default function EmployeesPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="Employees"
        section="employees"
        lede="Everyone on the payroll. Only you, each employee and your accountant can see what they earn."
      />
      <CompanyGate>
        <Roster />
        <SalaryLinks />
      </CompanyGate>
    </div>
  );
}
