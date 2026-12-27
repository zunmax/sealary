import { AccountGate } from "@/components/session/AccountGate";
import { PageHeader } from "@/components/shell/PageHeader";
import type { PayrollSide } from "@/lib/nav";
import { AccountingView } from "./AccountingView";

const LEDE: Record<PayrollSide, string> = {
  employer:
    "Every private transaction in one ledger, which you can share with an accountant to read.",
  employee: "Every private payment in one ledger, which you can share with an accountant to read.",
};

export function AccountingPage({ side }: { side: PayrollSide }) {
  return (
    <div className="page stagger">
      <PageHeader title="Accounting" section="accounting" lede={LEDE[side]} />
      <AccountGate>
        <AccountingView />
      </AccountGate>
    </div>
  );
}
