"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { sideOf } from "@/lib/nav";
import { defaultPayer, relayerPayer, type FeePayer } from "./relayer";
import { useReadySession } from "./session";

/** What decides who can pay for sending some balance. */
type Payable = {
  /** Whether its holder has XLM for the network fee. */
  hasGas: boolean;
  /** Whether the relayer can send it. */
  canRelay: boolean;
};

type FeeChoice = {
  payer: FeePayer;
  canChoose: boolean;
  /** How many transactions the relayer still sends for free. */
  freeLeft: number;
  /** Whether an employee pays with gas. Everyone can see who sent them that XLM, and no wallet is asked for more. */
  isOwnGas: boolean;
  /** Whether they have to send XLM to their gas first. */
  isGasMissing: boolean;
  /** Who would pay for another balance after the same choice. */
  payerOf(balance: Payable): FeePayer;
  choose(payer: "gas" | "relayer"): void;
};

/** Who pays the network fee of a transaction that takes money from `balance`, at first as `defaultPayer` says. */
export function useFeePayer(balance: Payable): FeeChoice {
  const { freeTransactions } = useReadySession();
  const side = sideOf(usePathname());
  const [chosen, setChosen] = useState<"gas" | "relayer" | null>(null);
  const picked = chosen === "relayer" ? relayerPayer(freeTransactions) : chosen;
  const payerOf = ({ hasGas, canRelay }: Payable): FeePayer =>
    canRelay ? (picked ?? defaultPayer(side, hasGas, freeTransactions)) : "gas";
  const payer = payerOf(balance);
  const isOwnGas = side === "employee" && payer === "gas";
  return {
    payer,
    canChoose: balance.canRelay,
    freeLeft: freeTransactions ?? 0,
    isOwnGas,
    isGasMissing: isOwnGas && !balance.hasGas,
    payerOf,
    choose: setChosen,
  };
}
