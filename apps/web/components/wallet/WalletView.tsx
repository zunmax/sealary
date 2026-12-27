"use client";

import { AccountGate } from "@/components/session/AccountGate";
import type { PayrollSide } from "@/lib/nav";
import { EmployeeWallet } from "./EmployeeWallet";
import { EmployerWallet } from "./EmployerWallet";

export function WalletView({ side }: { side: PayrollSide }) {
  return <AccountGate>{side === "employer" ? <EmployerWallet /> : <EmployeeWallet />}</AccountGate>;
}
