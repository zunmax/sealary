import { Keypair } from "@stellar/stellar-sdk";

/** Signs `message` as a SEP-53 message with the wallet's key and returns the raw 64-byte ed25519 signature. */
export type MessageSigner = (message: string) => Promise<Uint8Array>;

/** Whether `signature` is `wallet`'s SEP-53 signature of `message`. */
export const isSignedBy = (wallet: string, message: string, signature: Uint8Array): boolean =>
  Keypair.fromPublicKey(wallet).verifyMessage(message, signature);

/** Asks the wallet to sign `message` and checks the signature is `owner`'s SEP-53 signature of it. */
export async function signedBy(
  signMessage: MessageSigner,
  owner: string,
  message: string,
): Promise<Uint8Array> {
  const signature = await signMessage(message);
  if (!isSignedBy(owner, message, signature)) {
    throw new Error(
      "This wallet's message signature does not follow SEP-53, so it cannot be used with Sealary. Use another wallet.",
    );
  }
  return signature;
}
