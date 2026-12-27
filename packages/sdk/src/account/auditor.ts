import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  auditorPublicKey,
  pointToBytes,
  type ChainClient,
  type KeyPair,
} from "stellar-confidential-token-sdk";

import type { AccountCall } from "./contract-account";
import { auditorSecret, type AccountSecrets } from "./keys";

/** Epochs searched when matching the registry's key; each revocation uses one. */
const MAX_EPOCHS = 1024;

/** The 64-byte public key of auditor secret `k`, as the registry stores it. */
export const auditorKeyBytes = (k: bigint): Uint8Array => pointToBytes(auditorPublicKey(k));

const pointVal = (k: bigint) => xdr.ScVal.scvBytes(auditorKeyBytes(k));

/** Who owns `auditorId` on the registry, or `null` while it is free. */
export async function auditorOwner(client: ChainClient, auditorId: number): Promise<string | null> {
  const rv = await client.simulate(client.cfg.contracts.auditor, "owner_of", [
    xdr.ScVal.scvU32(auditorId),
  ]);
  return (scValToNative(rv) as string | undefined) ?? null;
}

/** The auditor id `account` registered under on the token. */
export async function auditorIdOf(client: ChainClient, account: string): Promise<number> {
  const registered = await client.confidentialBalance(account);
  if (!registered) throw new Error("Set up your private account first.");
  return registered.auditorId;
}

/** The call by which `owner` replaces the key of `auditorId` with the public key of `k`; from then on the token encrypts for `k` only. */
export const rotateAuditorCall = (
  client: ChainClient,
  owner: string,
  auditorId: number,
  k: bigint,
): AccountCall => ({
  contract: client.cfg.contracts.auditor,
  method: "rotate_key",
  args: [xdr.ScVal.scvU32(auditorId), pointVal(k), new Address(owner).toScVal()],
});

/** The account's own auditor id and key, and the epoch whose auditor secret that key belongs to. The server that reads the
registry could name a key of its own and then read what is encrypted for it, so only a key of this wallet is accepted. */
export async function ownAuditor(
  client: ChainClient,
  { root, address }: Pick<AccountSecrets, "root" | "address">,
): Promise<{ auditorId: number; epoch: number; key: KeyPair["Y"] }> {
  const auditorId = await auditorIdOf(client, address);
  const key = await client.auditorKey(auditorId);
  for (let epoch = 0; epoch < MAX_EPOCHS; epoch++) {
    if (key.equals(auditorPublicKey(auditorSecret(root, epoch)))) return { auditorId, epoch, key };
  }
  throw new Error("The auditor key on chain was not made by this wallet.");
}
