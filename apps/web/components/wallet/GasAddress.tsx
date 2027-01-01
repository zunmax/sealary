"use client";

import { FEE_RESERVE, feeWallet } from "@sealary/sdk";
import { GasWarning } from "@/components/transfer/GasWarning";
import { ActionButton } from "@/components/ui/ActionButton";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { formatStroops, wholeCents } from "@/lib/format";
import { transfersLeft } from "@/lib/gas-balance";
import { ensureFunded } from "@/lib/stellar/ensure-account";
import { useReadySession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import { AddressBox } from "./AddressBox";

/** An amount worth sending, in stroops: 5 XLM. */
const SUGGESTED = 50_000_000n;

/** How an employee gets XLM to pay network fees themselves. Sealary never moves XLM there from their connected wallet,
because that would show whose account it is. */
export function GasAddress() {
  const { client, secrets, feeBalance, refresh } = useReadySession();
  const funding = useAction(refresh);
  const gas = feeWallet(secrets).publicKey();
  return (
    <>
      {funding.error && <ProblemBanner text={funding.error} />}
      <p>
        Your gas holds{" "}
        <b className="num">{feeBalance === null ? "…" : formatStroops(wholeCents(feeBalance))}</b>{" "}
        XLM. To add more, copy its address and send XLM to it. {formatStroops(SUGGESTED)} XLM are
        enough for about {transfersLeft(SUGGESTED)} payments, and {formatStroops(FEE_RESERVE)} XLM
        always stay.
      </p>
      <AddressBox address={gas} label="Copy the address of your gas" />
      {/** Stellar gives test XLM only to an address that does not exist yet. */}
      {(feeBalance === 0n || funding.isBusy || funding.isDone) && (
        <ActionButton
          className="btn"
          step={funding.step}
          isDone={funding.isDone}
          doneText="Test XLM added"
          onClick={() => void funding.run((progress) => ensureFunded(client, gas, progress))}
        >
          Get free test XLM
        </ActionButton>
      )}
      <GasWarning />
    </>
  );
}
