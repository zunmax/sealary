"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LOST_AFTER_SECONDS, transferStatus, type Transfer } from "@sealary/sdk";
import { nowSeconds } from "@/lib/calendar";
import { useStored } from "@/lib/use-stored";
import { requestDelivery } from "./keeper";
import { useReadySession } from "./session";
import {
  deliver,
  forgetTransfer,
  markArrived,
  parseTransfers,
  recordTransfer,
  replaceHash,
  transfersKey,
  type SentTransfer,
} from "./transfers";

/** `unseen`: Circle should know the transaction by now, and does not. `late`: Circle signed it, and the keeper has not
delivered it. `lost`: Circle never saw the transaction. */
export type TransferView = SentTransfer & {
  state: "confirming" | "unseen" | "delivering" | "late" | "lost" | "arrived";
};

/** A transfer that has not arrived. */
export type PendingTransfer = TransferView & { state: Exclude<TransferView["state"], "arrived"> };

export const isPending = (transfer: TransferView): transfer is PendingTransfer =>
  transfer.state !== "arrived";

const POLL_MS = 5_000;
/** The keeper looks at a new transfer every few seconds, and at an old one once a minute. */
const LATE_AFTER_MS = 75_000;
/** Circle sees a transaction within minutes of its block. */
const UNSEEN_AFTER_SECONDS = 10 * 60;

/** The connected wallet's transfers from other chains, newest first, followed until they arrive. */
export function useTransfers() {
  const { client, address, signer, refresh } = useReadySession();
  const [stored] = useStored(transfersKey(address));
  const sent = useMemo(() => parseTransfers(stored), [stored]);
  const [states, setStates] = useState<Record<string, TransferView["state"]>>({});
  const signedAt = useRef(new Map<string, number>());

  const check = useCallback(
    async (transfer: SentTransfer): Promise<void> => {
      const { undelivered, isConfirming, isSeen } = await transferStatus(client, transfer);
      let state: TransferView["state"];
      if (undelivered.length === 0 && !isConfirming) {
        markArrived(address, transfer.hash);
        await refresh();
        return;
      }
      if (undelivered.length > 0) {
        const since = signedAt.current.get(transfer.hash) ?? Date.now();
        signedAt.current.set(transfer.hash, since);
        state = Date.now() - since > LATE_AFTER_MS ? "late" : "delivering";
      } else {
        const age = nowSeconds() - transfer.sentAt;
        if (isSeen || age <= UNSEEN_AFTER_SECONDS) state = "confirming";
        else state = age > LOST_AFTER_SECONDS ? "lost" : "unseen";
      }
      setStates((all) => ({ ...all, [transfer.hash]: state }));
    },
    [address, client, refresh],
  );

  useEffect(() => {
    const waiting = sent.filter((t) => !t.hasArrived);
    if (waiting.length === 0) return;
    let timer: ReturnType<typeof setTimeout>;
    let isLive = true;
    const poll = async () => {
      /** A failed check leaves the last known state until the next one. */
      await Promise.allSettled(waiting.map(check));
      if (isLive) timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => {
      isLive = false;
      clearTimeout(timer);
    };
  }, [sent, check]);

  const transfers: TransferView[] = sent.map((t) => ({
    ...t,
    state: t.hasArrived ? "arrived" : (states[t.hash] ?? "confirming"),
  }));
  return {
    transfers,
    add: (transfer: Transfer, amount: bigint) => recordTransfer(address, transfer, amount),
    remove: (hash: string) => forgetTransfer(address, hash),
    deliver: (transfer: Transfer) => deliver(client, signer, transfer),
    /** Follows a transfer under the hash in `text`, which it got when its owner sped it up in the wallet. */
    follow: async ({ domain, hash }: Transfer, text: string): Promise<void> => {
      const next = /0x[0-9a-f]{64}(?![0-9a-f])/i.exec(text)?.[0].toLowerCase();
      if (!next)
        throw new Error(
          "Paste the whole transaction hash. It starts with 0x and has 66 characters.",
        );
      if (sent.some((t) => t.hash.toLowerCase() === next))
        throw new Error(
          "Your history already has this transaction. Enter the new hash from your wallet.",
        );
      if (!(await transferStatus(client, { domain, hash: next })).isSeen)
        throw new Error(
          "Circle does not know this transaction. Check the hash, or try again in a few minutes.",
        );
      replaceHash(address, hash, next);
      await requestDelivery({ domain, hash: next });
    },
  };
}
