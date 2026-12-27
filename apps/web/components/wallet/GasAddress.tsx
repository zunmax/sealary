"use client";

import { FEE_RESERVE, feeWallet } from "@sealary/sdk";
import { GasWarning } from "@/components/transfer/GasWarning";
import { formatStroops, wholeCents } from "@/lib/format";
import { transfersLeft } from "@/lib/gas-balance";
import { useReadySession } from "@/lib/stellar/session";
import { AddressBox } from "./AddressBox";

/** An amount worth sending, in stroops: 5 XLM. */
const SUGGESTED = 50_000_000n;

/** Where an employee sends XLM to pay network fees themselves. Sealary never moves XLM there from their connected wallet,
because that would show whose account it is. */
export function GasAddress() {
  const { secrets, feeBalance } = useReadySession();
  return (
    <>
      <p>
        Your gas holds{" "}
        <b className="num">{feeBalance === null ? "…" : formatStroops(wholeCents(feeBalance))}</b>{" "}
        XLM. To add more, copy its address and send XLM to it. {formatStroops(SUGGESTED)} XLM are
        enough for about {transfersLeft(SUGGESTED)} payments, and {formatStroops(FEE_RESERVE)} XLM
        always stay.
      </p>
      <AddressBox address={feeWallet(secrets).publicKey()} label="Copy the address of your gas" />
      <GasWarning />
    </>
  );
}
