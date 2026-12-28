"use client";

import { feeWallet } from "@sealary/sdk";
import { HistoryList } from "@/components/history/HistoryList";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { useReadyCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import { gasEntries } from "@/lib/wallet-history";
import { GasForm } from "./GasForm";

/** The company's XLM for gas: the form that adds more or takes it out, and what moved. */
export function CompanyGas() {
  const { address, secrets, publicActivity, isPublicActivityRead, historyError, agents } =
    useReadySession();
  const { names, refresh } = useReadyCompany();
  return (
    <section className="grid">
      <div className="span-6">
        <GasForm reread={refresh} />
      </div>
      <div className="span-6">
        <div className="card">
          <div className="card-strip">History</div>
          <div className="card-well">
            {historyError && <ProblemBanner text={historyError} onRetry={refresh} />}
            <HistoryList
              label="Gas history"
              entries={gasEntries({
                publicActivity,
                wallet: address,
                names,
                feeAddress: feeWallet(secrets).publicKey(),
                agents,
              })}
              filter="All"
              isLoading={!isPublicActivityRead}
              isStretched
            />
          </div>
        </div>
      </div>
    </section>
  );
}
