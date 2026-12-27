import type { Metadata } from "next";
import { HomeView } from "@/components/home/HomeView";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Dashboard" };

export default function EmployeeDashboardPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="Dashboard"
        section="dashboard"
        lede="What you received each month and every transfer in your wallet."
      />
      <HomeView side="employee" />
    </div>
  );
}
