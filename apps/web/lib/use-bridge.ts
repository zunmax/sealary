"use client";

import { useCallback, useState } from "react";
import {
  SOURCE_CHAINS,
  bridgeFee,
  circleFeeBps,
  circleFeeLimit,
  sourceBalance,
  type SourceChain,
} from "@sealary/sdk";
import { useEthereumConnection } from "./ethereum-wallets";
import { explain } from "./stellar/errors";
import { useReadySession } from "./stellar/session";
import { useLatestRead } from "./stellar/use-latest-read";

/** USDC in stroops by chain, for the Ethereum account they were read for. */
type SourceBalances = { account: string | null; byChain: Record<number, bigint> };

/** Network logos by Circle's number for the chain. */
export const NETWORK_LOGOS: Record<number, string> = {
  0: "/networks/ethereum.svg",
  3: "/networks/arbitrum.svg",
  6: "/networks/base.svg",
  26: "/networks/arc.svg",
};

const NO_BALANCES: Record<number, bigint> = {};
const noop = () => undefined;

/** The connected Ethereum wallet with its USDC on every chain, and what bringing `amount` stroops from `chain` costs. */
export function useBridge(chain: SourceChain, amount: bigint) {
  const { client } = useReadySession();
  const connection = useEthereumConnection();
  const account = connection.connected?.account ?? null;
  /** Circle's fee for each chain, by domain, for the estimate; sending reads it again. */
  const [circleFees, setCircleFees] = useState<Record<number, number>>({});
  /** Why Circle's fee for the chain `domain` could not be read. */
  const [feeError, setFeeError] = useState<{ domain: number; text: string } | null>(null);
  const [held, setHeld] = useState<SourceBalances>({ account: null, byChain: NO_BALANCES });
  const { domain } = chain;

  const readCircleFee = useCallback(
    async () => [chain.domain, await circleFeeBps(chain)] as const,
    [chain],
  );
  const showCircleFee = useCallback(([of, bps]: readonly [number, number]) => {
    setCircleFees((all) => ({ ...all, [of]: bps }));
    setFeeError(null);
  }, []);
  const failCircleFee = useCallback(
    (e: unknown) => setFeeError({ domain, text: explain(e) }),
    [domain],
  );
  const rereadCircleFee = useLatestRead(readCircleFee, showCircleFee, failCircleFee);

  /** Never rejects: a network that does not answer is left out, and the others still show. */
  const readBalances = useCallback(async (): Promise<SourceBalances> => {
    if (!account) return { account, byChain: NO_BALANCES };
    const reads = await Promise.allSettled(
      SOURCE_CHAINS.map(async (c) => [c.domain, await sourceBalance(c, account)] as const),
    );
    return {
      account,
      byChain: Object.fromEntries(
        reads.flatMap((read) => (read.status === "fulfilled" ? [read.value] : [])),
      ),
    };
  }, [account]);
  const rereadBalances = useLatestRead(readBalances, setHeld, noop);

  const isRead = held.account === account;
  const balances = isRead ? held.byChain : NO_BALANCES;
  const balance = balances[domain];
  const circleBps = circleFees[domain];
  const circleFee = circleBps === undefined ? null : circleFeeLimit(amount, circleBps);
  /** Sealary's fee is on what Circle leaves, so neither it nor the total is known without Circle's. */
  const sealaryFee = circleFee === null ? null : bridgeFee(client, amount - circleFee);

  return {
    connection,
    /** By domain; a chain whose balance is not known is missing. */
    balances,
    /** What the wallet holds on `chain`. */
    balance,
    circleFee,
    sealaryFee,
    /** The least that arrives on Stellar; `null` until Circle's fee is read. */
    received: circleFee === null || sealaryFee === null ? null : amount - circleFee - sealaryFee,
    /** What could not be read for `chain`. */
    unread:
      (circleBps === undefined && feeError?.domain === domain ? feeError.text : null) ??
      (account !== null && isRead && balance === undefined
        ? `Your balance on ${chain.name} could not be read.`
        : null),
    /** Where a network takes its fee in USDC, sending the whole balance would leave nothing to pay it with. */
    canSendAll: balance !== undefined && balance > 0n && chain.gas.symbol !== "USDC",
    reread: () => Promise.all([rereadBalances(), rereadCircleFee()]),
  };
}
