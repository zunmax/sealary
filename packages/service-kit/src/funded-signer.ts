import { setTimeout as pause } from "node:timers/promises";
import { friendbot, type Network } from "@sealary/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { keypairSigner, type Signer } from "stellar-confidential-token-sdk";

import { reasonOf } from "./reason";

const ATTEMPTS = 10;
const RETRY_MS = 3_000;

/** A new wallet with test XLM, whose key exists only in this process. Each attempt uses a new key, since Friendbot
refuses one that it funded without its answer arriving. */
export async function fundedSigner(network: Network, attempt = 1): Promise<Signer> {
  const key = Keypair.random();
  try {
    await friendbot(network, key.publicKey());
  } catch (e) {
    if (attempt === ATTEMPTS) throw e;
    console.error(`Friendbot did not fund a key, retrying: ${reasonOf(e)}`);
    await pause(RETRY_MS);
    return fundedSigner(network, attempt + 1);
  }
  return keypairSigner(key.secret(), network.passphrase);
}
