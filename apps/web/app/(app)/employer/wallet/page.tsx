import type { Metadata } from "next";
import { WalletPage } from "@/components/wallet/WalletPage";

export const metadata: Metadata = { title: "Wallet" };

export default function EmployerWalletPage() {
  return <WalletPage side="employer" />;
}
