"use client";

import { withPayers } from "@/lib/salary-view";
import { useCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import { useSalaries } from "@/lib/stellar/use-salaries";
import { LedgerCard } from "./LedgerCard";
import { SharingCard } from "./SharingCard";

/** The account's own ledger and who it is shared with. An employee has none to share before their first salary is added. */
export function AccountingView() {
  const { account, secrets, activity, state } = useReadySession();
  const { salaries } = useSalaries();
  const company = useCompany();
  const ledger = (
    <LedgerCard
      title="Your ledger"
      rows={withPayers(activity, salaries ?? [])}
      names={company.names}
      isLoading={state === null}
      emptyText="No payments yet"
    />
  );
  if (!account) return ledger;
  return (
    <section className="grid">
      <div className="span-8">{ledger}</div>
      <div className="span-4">
        <SharingCard secrets={secrets} />
      </div>
    </section>
  );
}
