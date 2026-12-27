"use client";

import { ColumnChart } from "@/components/charts/ColumnChart";
import { WalletHistory } from "@/components/history/WalletHistory";
import { useCompany } from "@/lib/stellar/company";
import { useSession } from "@/lib/stellar/session";

type ActivityRowProps = {
  title: string;
  empty: string;
  label: string;
  months: { label: string; value: number }[];
};

/** The monthly totals chart and the history as two equal cards. */
export function ActivityRow({ title, empty, label, months }: ActivityRowProps) {
  const { activity, state } = useSession();
  const company = useCompany();
  return (
    <section className="grid">
      <div className="span-6">
        <div className="card">
          <div className="card-strip">{title}</div>
          <div className="card-well">
            <ColumnChart
              data={months}
              unit="cUSDC"
              seriesLabel={label}
              emptyText={state ? empty : "Reading your transactions"}
            />
          </div>
        </div>
      </div>
      <div className="span-6">
        <WalletHistory entries={activity} isLoading={state === null} names={company.names} />
      </div>
    </section>
  );
}
