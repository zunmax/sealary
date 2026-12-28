"use client";

import { usePathname } from "next/navigation";
import { Wallet } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { RetryButton } from "@/components/ui/RetryButton";
import { sideOf } from "@/lib/nav";
import { useSession } from "@/lib/stellar/session";
import { useAccountPrompt } from "./AccountPrompt";
import { GateCard } from "./GateCard";
import { readiness } from "./readiness";
import { SignInCard } from "./SignInCard";

/** Shows `children` once the private account can be used. Until then one card of the same size names the next step. */
export function AccountGate({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const openPrompt = useAccountPrompt();
  const side = sideOf(usePathname());
  const stage = readiness(session, side);

  if (stage === "checking")
    return (
      <GateCard
        title="Looking for your wallet"
        text="Checking for a wallet connected earlier."
        isBusy
      />
    );
  if (stage === "disconnected") {
    return (
      <GateCard
        title="Connect your wallet"
        text="Connect a Stellar wallet set to Testnet to see this page. Nothing moves until you approve it."
        hasArt
      >
        <button type="button" className="btn btn-primary" onClick={openPrompt}>
          <Icon icon={Wallet} size={18} />
          Connect wallet
        </button>
      </GateCard>
    );
  }
  if (stage === "locked" || stage === "missing" || stage === "unlinked")
    return <SignInCard side={side} stage={stage} />;
  if (stage === "reading") {
    const problem = session.syncError ?? session.historyError;
    return problem ? (
      <GateCard title="Could not read your account" text={problem}>
        <RetryButton className="btn btn-primary" onRetry={session.refresh} />
      </GateCard>
    ) : (
      <GateCard title="Reading your account" text="Loading balances from Stellar testnet." isBusy />
    );
  }
  return (
    <>
      {session.syncError && <ProblemBanner text={session.syncError} onRetry={session.refresh} />}
      {children}
    </>
  );
}
