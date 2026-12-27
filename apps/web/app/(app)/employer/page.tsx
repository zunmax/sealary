import type { Metadata } from "next";
import { HomeView } from "@/components/home/HomeView";
import { PageHeader } from "@/components/shell/PageHeader";
import { SplitButton } from "@/components/shell/SplitButton";
import { payrollActions } from "@/lib/nav";

export const metadata: Metadata = { title: "Dashboard" };

export default function EmployerDashboardPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="Dashboard"
        section="dashboard"
        lede="Salaries paid each month and every transfer in your wallet."
      >
        <SplitButton
          label="Run payroll"
          href="/employer/payroll-runs"
          menuLabel="More payroll actions"
          items={payrollActions}
        />
      </PageHeader>
      <HomeView side="employer" />
    </div>
  );
}
