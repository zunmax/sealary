"use client";

import { ConvertForm } from "@/components/transfer/ConvertForm";
import { ShieldForm } from "@/components/transfer/ShieldForm";
import { Tabs } from "@/components/ui/Tabs";
import type { useTransfers } from "@/lib/stellar/use-transfers";
import type { WalletMoves } from "@/lib/stellar/use-wallet-moves";
import { useUrlChoice } from "@/lib/use-url-choice";

const DIRECTIONS = ["To cUSDC", "To USDC"] as const;

type CompanyConvertCardProps = {
  moves: WalletMoves;
  transfers: ReturnType<typeof useTransfers>;
};

/** Turns an employer's money into the company's cUSDC, and cUSDC back into USDC. */
export function CompanyConvertCard({ moves, transfers }: CompanyConvertCardProps) {
  const [direction, setDirection] = useUrlChoice("convert", DIRECTIONS);
  const { shielding, unshielding, isMoving } = moves;
  const tabs = (
    <Tabs
      label="Choose what to convert to"
      options={DIRECTIONS}
      value={direction}
      disabled={isMoving}
      onChange={setDirection}
    />
  );
  return direction === "To cUSDC" ? (
    <ConvertForm
      action={shielding}
      isBlocked={isMoving}
      onSent={transfers.add}
      onFailed={transfers.remove}
      tabs={tabs}
    />
  ) : (
    <ShieldForm
      direction="Convert back"
      accountName="Company"
      action={unshielding}
      isBlocked={isMoving}
      tabs={tabs}
    />
  );
}
