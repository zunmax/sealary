"use client";

import { GateCard } from "@/components/session/GateCard";

/** Replaces only the page, so the wallet stays unlocked and an agent's work goes on. */
export default function AppPageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="page">
      <GateCard
        title="This page stopped working"
        text="Something went wrong while showing it. A payment that was already sent is not affected; check it on the Payroll runs or Wallet page before you send it again."
      >
        <button type="button" className="btn btn-primary" onClick={retry}>
          Try again
        </button>
      </GateCard>
    </div>
  );
}
