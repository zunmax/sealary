"use client";

import { Eye, LockSimple } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { balanceSeries } from "@/lib/activity-view";
import { roundedStroops } from "@/lib/format";
import { useSession } from "@/lib/stellar/session";
import { SummaryTile } from "./SummaryTile";

/** The private and the public USDC balance, as the first two of the summary tiles. */
export function BalanceTiles() {
  const { state, balances, accountBalances, activity } = useSession();
  const total = (state?.spendable.v ?? 0n) + (state?.receiving.v ?? 0n);
  /** Unshielded USDC stays in the private account, apart from what the connected wallet has. */
  const publicUsdc = (balances?.usdc ?? 0n) + (accountBalances?.USDC ?? 0n);
  return (
    <>
      <SummaryTile
        label="Private balance"
        icon={LockSimple}
        tone="accent"
        value={state ? roundedStroops(total) : "…"}
        unit="cUSDC"
        trend={balanceSeries(activity)
          .slice(-30)
          .map((point) => point.balance)}
        note={
          <>
            <Icon icon={LockSimple} size={14} />
            Hidden on Stellar
          </>
        }
      />
      <SummaryTile
        label="Public USDC"
        icon={Eye}
        tone="blue"
        value={roundedStroops(publicUsdc)}
        unit="USDC"
        note="Visible on Stellar"
      />
    </>
  );
}
