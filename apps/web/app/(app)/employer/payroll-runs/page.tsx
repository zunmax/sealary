import type { Metadata } from "next";
import { PayRunsView } from "@/components/payroll/PayRunsView";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Payroll runs" };

export default function PayrollRunsPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="Payroll runs"
        section="payroll"
        lede="Pay the employees you choose, now or on a payday. Stellar never shows how much."
      />
      <PayRunsView />
    </div>
  );
}
