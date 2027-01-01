import {
  DEPLOYMENT,
  deliverTransfer,
  ensureUsdcTrustline,
  transferStatus,
  type SealaryClient,
  type Transfer,
} from "@sealary/sdk";
import type { Signer } from "stellar-confidential-token-sdk";
import { z } from "zod";
import { nowSeconds } from "@/lib/calendar";
import { writeStored } from "@/lib/use-stored";

/** A transfer this browser sent from another chain; `amount` is in stroops and `sentAt` in Unix seconds. */
const sentTransfer = z.object({
  domain: z.number(),
  hash: z.string(),
  amount: z.string().regex(/^\d+$/),
  sentAt: z.number(),
  hasArrived: z.boolean(),
});
export type SentTransfer = z.infer<typeof sentTransfer>;

const MAX_KEPT = 50;

/** Where this browser keeps the transfers of the Stellar wallet `address`. Only the bridge that a transfer was sent to can
pay it out. */
export const transfersKey = (address: string) =>
  `sealary:transfers:${DEPLOYMENT.bridge.contract}:${address}`;

/** Reads a saved list, newest first; a damaged one counts as empty. */
export function parseTransfers(stored: string | null): SentTransfer[] {
  try {
    return z.array(sentTransfer).parse(JSON.parse(stored ?? "[]"));
  } catch {
    return [];
  }
}

/** Starts from what is stored now, since another tab may have changed it. */
function change(address: string, edit: (transfers: SentTransfer[]) => SentTransfer[]): void {
  const key = transfersKey(address);
  writeStored(
    key,
    JSON.stringify(edit(parseTransfers(localStorage.getItem(key))).slice(0, MAX_KEPT)),
  );
}

export const recordTransfer = (address: string, transfer: Transfer, amount: bigint): void =>
  change(address, (all) => [
    {
      ...transfer,
      amount: amount.toString(),
      sentAt: nowSeconds(),
      hasArrived: false,
    },
    ...all,
  ]);

export const forgetTransfer = (address: string, hash: string): void =>
  change(address, (all) => all.filter((t) => t.hash !== hash));

export const replaceHash = (address: string, hash: string, next: string): void =>
  change(address, (all) => all.map((t) => (t.hash === hash ? { ...t, hash: next } : t)));

export const markArrived = (address: string, hash: string): void =>
  change(address, (all) => all.map((t) => (t.hash === hash ? { ...t, hasArrived: true } : t)));

/** Looks at the transfers of `address` that are on their way, and marks those that arrived. A look that fails leaves its
transfer as it is. */
export async function markArrivals(client: SealaryClient, address: string): Promise<void> {
  const onTheWay = parseTransfers(localStorage.getItem(transfersKey(address))).filter(
    (t) => !t.hasArrived,
  );
  await Promise.allSettled(
    onTheWay.map(async (transfer) => {
      const { undelivered, isConfirming } = await transferStatus(client, transfer);
      if (undelivered.length === 0 && !isConfirming) markArrived(address, transfer.hash);
    }),
  );
}

/** Delivers a signed transfer from the connected wallet, which pays the network fee. */
export async function deliver(
  client: SealaryClient,
  signer: Signer,
  transfer: Transfer,
): Promise<void> {
  const { undelivered, isConfirming } = await transferStatus(client, transfer);
  if (undelivered.length === 0) {
    if (isConfirming)
      throw new Error("Circle has not confirmed this transfer yet. Try again in a few minutes.");
    return;
  }
  /** The trustline may have been removed since the transfer was sent, and nothing can be paid out without it. */
  await ensureUsdcTrustline(client, signer);
  try {
    for (const burn of undelivered) await deliverTransfer(client, signer, burn);
  } catch (e) {
    /** The keeper may have delivered it in the meantime. */
    if ((await transferStatus(client, transfer)).undelivered.length > 0) throw e;
  }
}
