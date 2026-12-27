import type { Metadata } from "next";
import { SharedLedgersView } from "@/components/accounting/SharedLedgersView";
import { AccountGate } from "@/components/session/AccountGate";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Shared ledgers" };

export default function AccountantPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="Shared ledgers"
        section="accounting"
        lede="Read the ledgers that companies and employees share with you. You can never move their money."
      />
      <AccountGate>
        <SharedLedgersView />
      </AccountGate>
    </div>
  );
}
