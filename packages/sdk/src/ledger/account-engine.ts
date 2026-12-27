import {
  StateDivergedError,
  StateEngine,
  ecdh,
  freshState,
  type AccountState,
  type KeyPair,
  type StateStore,
} from "stellar-confidential-token-sdk";

import type { AccountSecrets } from "../account/keys";
import { isAmount } from "../salaries/salary-key";
import { openReturned } from "../salaries/salary-receipt";
import { indexerFor, type History } from "../stellar/events";

type Incoming = ReturnType<StateEngine["decryptIncoming"]>;

/** The private balance of the account of `secrets`, computed from its events and kept in `store`. A salary that a company
took back is hidden in a way of its own, which the SDK's engine does not know. */
export class AccountEngine extends StateEngine {
  private readonly viewingKey: bigint;
  private readonly address: string;

  constructor(
    history: History,
    secrets: AccountSecrets,
    private readonly store: StateStore,
  ) {
    const { client } = history;
    super({
      client,
      store,
      keys: secrets.keys,
      address: secrets.address,
      fromLedger: client.deployment.fromLedger,
      indexer: indexerFor(history, secrets.address),
    });
    this.viewingKey = secrets.keys.vk;
    this.address = secrets.address;
  }

  /** A server that leaves out an event once would leave a wrong balance in `store`, so that one is then computed again from
  the deployment on. */
  override async sync(): Promise<AccountState> {
    try {
      return await super.sync();
    } catch (e) {
      if (!(e instanceof StateDivergedError)) throw e;
      await this.store.save(freshState(this.address));
      return super.sync();
    }
  }

  override decryptIncoming(rE: KeyPair["Y"], vTilde: bigint, sigma: bigint): Incoming {
    const received = super.decryptIncoming(rE, vTilde, sigma);
    if (isAmount(received.vTransfer)) return received;
    const { amount, blinding } = openReturned(ecdh(this.viewingKey, rE), { vTilde, sigma });
    return { vTransfer: amount, rTransfer: blinding };
  }
}
