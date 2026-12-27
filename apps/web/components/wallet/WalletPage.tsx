import { PageHeader } from "@/components/shell/PageHeader";
import type { PayrollSide } from "@/lib/nav";
import { WalletView } from "./WalletView";

const LEDE: Record<PayrollSide, string> = {
  employer: "Choose what you have. Your company gets cUSDC, which pays salaries.",
  employee: "Your salary comes here as private cUSDC. Unshield what you want to spend.",
};

export function WalletPage({ side }: { side: PayrollSide }) {
  return (
    <div className="page stagger">
      <PageHeader title="Wallet" lede={LEDE[side]} />
      <WalletView side={side} />
    </div>
  );
}
