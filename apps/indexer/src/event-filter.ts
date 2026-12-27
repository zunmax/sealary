import { Address, StrKey, xdr, type rpc } from "@stellar/stellar-sdk";

/** The topics of a USDC payment: its name, the sender, the recipient and the asset. */
const TRANSFER = "transfer";
const TRANSFER_TOPICS = 4;

/** Payments of the asset contract `usdc` to the address `treasury`, which are Sealary's fees. A Sealary account finds the
transactions that the relayer sent for it by them. */
type Fees = { usdc: string; treasury: string };

/** Chooses the events to store: all of the contract `token`, and `fees`. */
export class EventFilter {
  private readonly marks: Buffer[];

  /** The same choice in the form the RPC takes. */
  readonly forRpc: rpc.Api.EventFilter[];

  readonly treasury: string;
  private readonly usdc: string;

  constructor(
    readonly token: string,
    { usdc, treasury }: Fees,
  ) {
    this.usdc = usdc;
    this.treasury = treasury;
    this.marks = [
      Buffer.from(StrKey.decodeContract(token)),
      Buffer.from(StrKey.decodeEd25519PublicKey(treasury)),
    ];
    const toTreasury = [
      xdr.ScVal.scvSymbol(TRANSFER).toXdr("base64"),
      "*",
      new Address(treasury).toScVal().toXdr("base64"),
      "*",
    ];
    this.forRpc = [
      { type: "contract", contractIds: [token] },
      { type: "contract", contractIds: [usdc], topics: [toTreasury] },
    ];
  }

  /** False when no event in `ledger`, as XDR, can be wanted. Searching the bytes is far faster than decoding them. */
  mayBeIn(ledger: Buffer): boolean {
    return this.marks.some((mark) => ledger.includes(mark));
  }

  wants(contract: string, topics: xdr.ScVal[]): boolean {
    if (contract === this.token) return true;
    const [name, , to] = topics;
    return (
      contract === this.usdc &&
      topics.length === TRANSFER_TOPICS &&
      name?.type === "scvSymbol" &&
      name.value === TRANSFER &&
      to?.type === "scvAddress" &&
      Address.fromScVal(to).toString() === this.treasury
    );
  }
}
