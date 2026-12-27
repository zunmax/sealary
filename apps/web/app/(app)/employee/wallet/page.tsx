import type { Metadata } from "next";
import { SalaryLinkWatcher } from "@/components/wallet/SalaryLinkWatcher";
import { WalletPage } from "@/components/wallet/WalletPage";

export const metadata: Metadata = { title: "Wallet" };

export default function EmployeeWalletPage() {
  return (
    <>
      <SalaryLinkWatcher />
      <WalletPage side="employee" />
    </>
  );
}
