import type { Metadata } from "next";
import { AccountingPage } from "@/components/accounting/AccountingPage";

export const metadata: Metadata = { title: "Accounting" };

export default function EmployerAccountingPage() {
  return <AccountingPage side="employer" />;
}
