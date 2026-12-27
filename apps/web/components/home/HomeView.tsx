"use client";

import { AccountGate } from "@/components/session/AccountGate";
import type { PayrollSide } from "@/lib/nav";
import { EmployeeHome } from "./EmployeeHome";
import { EmployerHome } from "./EmployerHome";

export function HomeView({ side }: { side: PayrollSide }) {
  return <AccountGate>{side === "employer" ? <EmployerHome /> : <EmployeeHome />}</AccountGate>;
}
