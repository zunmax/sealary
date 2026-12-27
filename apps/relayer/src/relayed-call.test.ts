import assert from "node:assert/strict";
import { test } from "node:test";
import { RELAY_FEE, SealaryClient, accountAddressOf } from "@sealary/sdk";
import { Address, Asset, Keypair, Operation, nativeToScVal, xdr } from "@stellar/stellar-sdk";

import { relayedCall } from "./relayed-call";

const client = new SealaryClient();
const { token, underlying, treasury, accountFactory } = client.deployment;
const contractOf = (seed: number) => Address.contract(new Uint8Array(32).fill(seed)).toString();
const account = contractOf(1);
const stranger = contractOf(2);

const ONE = 10_000_000n;
const REFUSED = { status: 400 };

const addr = (address: string) => new Address(address).toScVal();
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
const proof = xdr.ScVal.scvBytes(new Uint8Array([1]));

/** An authorization that `signer` gave for its own address. The relayer leaves the signature itself to the contract. */
const signedBy = (signer: string) =>
  xdr.SorobanCredentials.sorobanCredentialsAddressV2(
    new xdr.SorobanAddressCredentials({
      address: new Address(signer).toScAddress(),
      nonce: 1n,
      signatureExpirationLedger: 1,
      signature: xdr.ScVal.scvVoid(),
    }),
  );

type Signed = { credentials?: xdr.SorobanCredentials[]; source?: string };

/** A contract call as the relayer receives it, signed by `account` unless `credentials` say otherwise. */
function invoke(
  contract: string,
  method: string,
  args: xdr.ScVal[],
  { credentials = [signedBy(account)], source }: Signed = {},
): string {
  const call = new xdr.InvokeContractArgs({
    contractAddress: new Address(contract).toScAddress(),
    functionName: method,
    args,
  });
  const auth = credentials.map(
    (each) =>
      new xdr.SorobanAuthorizationEntry({
        credentials: each,
        rootInvocation: new xdr.SorobanAuthorizedInvocation({
          function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call),
          subInvocations: [],
        }),
      }),
  );
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(call);
  return Operation.invokeHostFunction({ func, auth, source }).toXdr("base64");
}

type Call = [contract: string, method: string, ...args: xdr.ScVal[]];

const callVal = ([contract, method, ...args]: Call) =>
  xdr.ScVal.scvMap(
    Object.entries({
      args: xdr.ScVal.scvVec(args),
      contract: addr(contract),
      function: xdr.ScVal.scvSymbol(method),
    }).map(([name, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val })),
  );

const apply = (calls: Call[], notes: xdr.ScVal[] = [], signed?: Signed) =>
  invoke(account, "apply", [xdr.ScVal.scvVec(calls.map(callVal)), xdr.ScVal.scvVec(notes)], signed);

const claim: Call = [token, "claim", addr(account), proof];
const merge: Call = [token, "merge", addr(account)];
const send: Call = [token, "confidential_transfer", addr(account), addr(stranger), proof];
const sendWithFee = (fee: bigint): Call => [
  token,
  "transfer_with_fee",
  addr(account),
  addr(stranger),
  i128(fee),
  proof,
];
const unshield = (amount: bigint, to = account): Call => [
  token,
  "withdraw",
  addr(account),
  addr(to),
  i128(amount),
  proof,
];
const payUsdc = (to: string, amount: bigint, from = account): Call => [
  underlying,
  "transfer",
  addr(from),
  addr(to),
  i128(amount),
];
const fee = (amount: bigint) => payUsdc(treasury, amount);

const termsOf = (calls: Call[]) => relayedCall(client, apply(calls)).terms;

function refuses(cases: Record<string, string>): void {
  for (const [name, operation] of Object.entries(cases))
    assert.throws(() => relayedCall(client, operation), REFUSED, name);
}

test("adding a salary is free, and only together with the merge that follows it", () => {
  assert.equal(termsOf([claim, merge]), "salary");
  refuses({
    "without the merge": apply([claim]),
    "with a payment after it": apply([claim, merge, send]),
    "into another account": apply([[token, "claim", addr(stranger), proof], merge]),
  });
});

test("a private payment uses up a free transaction, or holds the whole fee", () => {
  assert.equal(termsOf([send]), "free");
  assert.equal(termsOf([merge, send]), "free");
  assert.equal(termsOf([sendWithFee(RELAY_FEE)]), "paid");
  refuses({
    "with a fee that is too low": apply([sendWithFee(RELAY_FEE - 1n)]),
    "with a second payment": apply([send, send]),
    "with a call after the fee": apply([sendWithFee(RELAY_FEE), fee(RELAY_FEE)]),
  });
});

test("unshielding pays 0.25%, and at least the lowest fee", () => {
  assert.equal(termsOf([unshield(ONE), fee(0n)]), "free");
  assert.equal(termsOf([merge, unshield(ONE), fee(RELAY_FEE)]), "paid");
  assert.equal(termsOf([unshield(1000n * ONE), fee((5n * ONE) / 2n)]), "paid");
  refuses({
    "with only the lowest fee for a large amount": apply([unshield(1000n * ONE), fee(RELAY_FEE)]),
    "with a fee below the lowest": apply([unshield(ONE), fee(RELAY_FEE - 1n)]),
    "with a negative fee": apply([unshield(ONE), fee(-1n)]),
    "without a fee call": apply([unshield(ONE)]),
    "with the fee to someone else": apply([unshield(ONE), payUsdc(stranger, RELAY_FEE)]),
    "to someone else": apply([unshield(ONE, stranger), fee(RELAY_FEE)]),
  });
});

test("public USDC goes out with its fee", () => {
  assert.equal(termsOf([payUsdc(stranger, ONE), fee(0n)]), "free");
  assert.equal(termsOf([payUsdc(stranger, ONE), fee(RELAY_FEE)]), "paid");
  refuses({
    "with a fee that is too low": apply([payUsdc(stranger, ONE), fee(1n)]),
    "after a merge, which it never needs": apply([merge, payUsdc(stranger, ONE), fee(RELAY_FEE)]),
    "out of another account": apply([payUsdc(account, ONE, stranger), fee(RELAY_FEE)]),
  });
});

test("the relayer sends nothing else for an account", () => {
  refuses({
    "no call": apply([]),
    "a merge alone": apply([merge]),
    "more than three calls": apply([merge, unshield(ONE), fee(RELAY_FEE), fee(RELAY_FEE)]),
    "a call of another contract": apply([[stranger, "confidential_transfer", addr(account)]]),
    "a change of its notes": apply([send], [xdr.ScVal.scvVoid()]),
    "another method of the account": invoke(account, "set_signers", []),
  });
});

test("only the account itself signs, and never the relayer's own wallet", () => {
  const source = xdr.SorobanCredentials.sorobanCredentialsSourceAccount();
  refuses({
    "signed by nobody": apply([send], [], { credentials: [] }),
    "signed by another account": apply([send], [], { credentials: [signedBy(stranger)] }),
    "with the sender's credentials": apply([send], [], { credentials: [source] }),
    "with the sender's beside its own": apply([send], [], {
      credentials: [signedBy(account), source],
    }),
    "in the name of another wallet": apply([send], [], { source: Keypair.random().publicKey() }),
  });
});

test("a new account is created only at the address that its keys belong to", () => {
  const signers = xdr.ScVal.scvSymbol("signers");
  const own = accountAddressOf(signers, client);
  const create = (signer: string, args = [signers]) =>
    invoke(accountFactory, "create", args, { credentials: [signedBy(signer)] });
  const { account: created, terms } = relayedCall(client, create(own));
  assert.deepEqual({ created, terms }, { created: own, terms: "newAccount" });
  refuses({
    "signed by another account": create(stranger),
    "without its keys": create(own, []),
    "through another method": invoke(accountFactory, "upgrade", [signers], {
      credentials: [signedBy(own)],
    }),
  });
});

test("what is not a contract call is refused", () => {
  const payment = Operation.payment({
    destination: Keypair.random().publicKey(),
    asset: Asset.native(),
    amount: "1",
  });
  refuses({
    "unreadable text": "not an operation",
    "a payment": payment.toXdr("base64"),
  });
});
