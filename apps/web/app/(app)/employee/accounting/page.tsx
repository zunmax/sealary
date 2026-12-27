import type { Metadata } from "next";
import { AccountingPage } from "@/components/accounting/AccountingPage";

export const metadata: Metadata = { title: "Accounting" };

export default function EmployeeAccountingPage() {
  return <AccountingPage side="employee" />;
}
