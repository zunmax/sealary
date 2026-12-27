import { Address, Asset, StrKey, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";

import { refuseSpenders } from "./deploy";
import type { SealaryClient } from "./network";
import { invokeAs, type Actor } from "./tx";
import { walletBalances } from "./usdc";

/** The two public assets Sealary moves; anyone can read their balances and transfers. */
export type PublicAsset = "XLM" | "USDC";

const addr = (a: string): xdr.ScVal => new Address(a).toScVal();

/** The least XLM, in stroops, that creates a Stellar account at an address nobody has used yet. */
const NEW_ACCOUNT_XLM = 10_000_000n;

/** Error codes of the XLM contract, which is Stellar's built-in asset contract. */
export const XLM_ERRORS: Record<number, string> = {
  10: "There is not enough XLM for this.",
};

/** The asset contract of XLM on a network. */
export const xlmContract = (networkPassphrase: string): string =>
  Asset.native().contractId(networkPassphrase);

const assetContract = (client: SealaryClient, asset: PublicAsset): string =>
  asset === "XLM" ? xlmContract(client.cfg.networkPassphrase) : client.deployment.underlying;

/** Public XLM and USDC, in stroops, held by a contract such as a Sealary account. */
export async function contractBalances(
  client: SealaryClient,
  contract: string,
): Promise<Record<PublicAsset, bigint>> {
  const balance = async (asset: PublicAsset) =>
    scValToNative(
      await client.simulate(assetContract(client, asset), "balance", [addr(contract)]),
    ) as bigint;
  const [XLM, USDC] = await Promise.all([balance("XLM"), balance("USDC")]);
  return { XLM, USDC };
}

/** Throws when `to` cannot take `amount` of `asset`, or is a contract that could never send it on. */
export async function assertCanReceive(
  client: SealaryClient,
  asset: PublicAsset,
  to: string,
  amount: bigint,
): Promise<void> {
  if (StrKey.isValidContract(to)) {
    const { token, verifier, auditorRegistry, accountFactory, bridge, underlying } =
      client.deployment;
    const shared = [
      token,
      verifier,
      auditorRegistry,
      accountFactory,
      bridge.contract,
      bridge.transmitter,
      underlying,
      xlmContract(client.cfg.networkPassphrase),
    ];
    if (shared.includes(to))
      throw new Error(
        "This is one of Sealary's own contracts, so the money would be lost. Use the address of a wallet.",
      );
    return refuseSpenders(client, [to]);
  }
  if (!StrKey.isValidEd25519PublicKey(to))
    throw new Error("Enter a Stellar address. It starts with G or C.");
  const { isFunded, hasTrustline } = await walletBalances(client, to);
  if (asset === "USDC" && !hasTrustline)
    throw new Error("The receiving wallet cannot hold USDC yet. Add its USDC trustline first.");
  if (asset === "XLM" && !isFunded && amount < NEW_ACCOUNT_XLM)
    throw new Error("This address is new on Stellar, so it needs at least 1 XLM.");
}

/** Sends `amount` stroops of a public asset from the actor's account to any Stellar address that can hold it. */
export async function sendPublic(
  client: SealaryClient,
  actor: Actor,
  asset: PublicAsset,
  to: string,
  amount: bigint,
): Promise<void> {
  await assertCanReceive(client, asset, to, amount);
  const args = [addr(actor.account), addr(to), nativeToScVal(amount, { type: "i128" })];
  await invokeAs(client, actor, assetContract(client, asset), "transfer", args, `Sending ${asset}`);
}
