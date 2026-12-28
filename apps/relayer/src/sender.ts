import {
  simulateOperation,
  submitOperations,
  toHex,
  type Payer,
  type SealaryClient,
} from "@sealary/sdk";
import { Operation, type xdr } from "@stellar/stellar-sdk";
import { Refused } from "service-kit/refused";
import type { Signer } from "stellar-confidential-token-sdk";

import { WalletPool } from "./wallet-pool";

/** XLM, in stroops, that one transaction may cost: 0.5 XLM. A private transfer costs about 0.012 on testnet. */
const MAX_COST = 5_000_000n;
/** How long a request waits for a free wallet, such as when a whole team adds its salaries at once. Whoever sent it gives up
after 240 seconds, and the transaction itself can take 180 of them. */
const WALLET_WAIT_SECONDS = 45;
/** About how long a transaction takes, after which a wallet is free again. */
const WALLET_FREE_SECONDS = 10;
/** The relayer's own transactions wait for a wallet like those of any other site. */
export const OWN_SITE = "relayer";

/** Sends operations from the relayer's wallets, which pay the network fees. */
export class Sender {
  private readonly pool: WalletPool;

  constructor(
    private readonly client: SealaryClient,
    wallets: Signer[],
  ) {
    this.pool = new WalletPool([...wallets]);
  }

  /** Fails when `operation` would, such as with a wrong signature. It needs no wallet. */
  async check(operation: xdr.Operation): Promise<void> {
    await simulateOperation(this.client, operation, "Relaying");
  }

  /** Sends `operation` for `site` from a free wallet, and returns the hash of its transaction. `allow` gets that hash right
  before the transaction is signed and sent, and refuses by throwing. */
  async send(
    operation: xdr.Operation,
    site: string,
    allow?: (hash: string) => void,
  ): Promise<string> {
    const wallet = await this.pool.take(WALLET_WAIT_SECONDS * 1000, site);
    if (!wallet)
      throw new Refused(503, "The relayer is busy. Try again in a moment.", WALLET_FREE_SECONDS);
    const payer: Payer = {
      ...wallet,
      cover: (tx) => {
        if (BigInt(tx.fee) > MAX_COST)
          throw new Refused(503, "The network is too expensive right now. Try again later.");
        /** The simulation has passed by now, so a transaction that would fail uses up no allowance. */
        allow?.(toHex(tx.hash()));
        return Promise.resolve(false);
      },
    };
    try {
      return (await submitOperations(this.client, payer, [operation], "Relaying")).hash;
    } finally {
      this.pool.giveBack(wallet);
    }
  }

  /** Calls the token for `site` where nobody has to sign. */
  async callToken(
    method: string,
    args: xdr.ScVal[],
    site: string,
    allow?: (hash: string) => void,
  ): Promise<void> {
    const contract = this.client.deployment.token;
    const operation = Operation.invokeContractFunction({ contract, function: method, args });
    await this.send(operation, site, allow);
  }
}
