"use client";

import { ShieldForm } from "@/components/transfer/ShieldForm";
import { Tabs } from "@/components/ui/Tabs";
import type { WalletMoves } from "@/lib/stellar/use-wallet-moves";
import { useUrlChoice } from "@/lib/use-url-choice";

const DIRECTIONS = ["Unshield", "Shield"] as const;

/** Turns an employee's cUSDC into USDC, and USDC of their connected wallet into cUSDC. */
export function EmployeeConvertCard({ moves }: { moves: WalletMoves }) {
  const [direction, setDirection] = useUrlChoice("convert", DIRECTIONS);
  const { shielding, unshielding, isMoving } = moves;
  return (
    <ShieldForm
      /** Each direction has its own amount and its own errors. */
      key={direction}
      direction={direction}
      accountName="Sealary account"
      action={direction === "Shield" ? shielding : unshielding}
      isBlocked={isMoving}
      tabs={
        <Tabs
          label="Choose a direction"
          options={DIRECTIONS}
          value={direction}
          disabled={isMoving}
          onChange={setDirection}
        />
      }
    />
  );
}
