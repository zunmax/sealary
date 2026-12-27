import type { Metadata } from "next";
import { GasView } from "@/components/gas/GasView";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Gas" };

export default function GasPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="Gas"
        lede="XLM that pays the network fees. A payroll run adds what is missing."
      />
      <GasView />
    </div>
  );
}
