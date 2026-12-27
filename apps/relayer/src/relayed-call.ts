import {
  RELAY_FEE,
  accountAddressOf,
  relayedUnshieldFee,
  type Deployment,
  type SealaryClient,
} from "@sealary/sdk";
import { Address, scValToNative, xdr } from "@stellar/stellar-sdk";
import { Refused } from "service-kit/refused";
import { z } from "zod";

/** Why the relayer sends a call. A new account needs a paid salary that waits for it, `salary` adds one, `free` uses up one
of the account's free transactions, and `paid` holds the fee. */
type Terms = "newAccount" | "salary" | "free" | "paid";

/** An operation to send, and the Sealary account that signed it. */
export type RelayedCall = { account: string; operation: xdr.Operation; terms: Terms };

/** The arguments of the account's `apply`: its calls, and changes of its notes, of which the relayer takes none. */
const applyArgs = z.tuple([
  z
    .array(z.object({ contract: z.string(), function: z.string(), args: z.array(z.unknown()) }))
    .min(1)
    .max(3),
  z.array(z.unknown()).length(0),
]);
type Call = z.infer<typeof applyArgs>[0][number];

const UNREADABLE = "Send the operation as a Sealary account signed it, as base64 XDR.";
const NOT_RELAYED =
  "The relayer creates Sealary accounts, adds salaries, and sends private payments, unshielding and public USDC with its fee.";

/** On what terms the relayer sends `calls`; `null` when it does not send them. Merging may come first in every private
payment, since the balance can need it, and follows a claimed salary. */
function termsOf(
  { token, underlying, treasury }: Deployment,
  account: string,
  calls: Call[],
): Terms | null {
  const isOwn = (call: Call | undefined, contract: string, name: string): boolean =>
    call?.contract === contract && call.function === name && call.args[0] === account;
  /** The amount of USDC that `call` names, in stroops; -1 when it names none. All of them name it third. */
  const amount = (call: Call | undefined): bigint => {
    const value = call?.args[2];
    return typeof value === "bigint" ? value : -1n;
  };
  /** A fee of 0 stands for a free transaction, and one between 0 and `due` is refused. */
  const termsFor = (fee: bigint, due: bigint): Terms | null => {
    if (fee === 0n) return "free";
    return fee >= due ? "paid" : null;
  };

  if (isOwn(calls[0], token, "claim"))
    return calls.length === 2 && isOwn(calls[1], token, "merge") ? "salary" : null;
  const isMerged = isOwn(calls[0], token, "merge");
  const [action, fee, ...more] = isMerged ? calls.slice(1) : calls;
  if (isOwn(action, token, "confidential_transfer")) return fee ? null : "free";
  if (isOwn(action, token, "transfer_with_fee"))
    return !fee && amount(action) >= RELAY_FEE ? "paid" : null;

  const isFee = isOwn(fee, underlying, "transfer") && fee?.args[1] === treasury;
  if (!isFee || more.length > 0) return null;
  if (isOwn(action, token, "withdraw"))
    return action?.args[1] === account
      ? termsFor(amount(fee), relayedUnshieldFee(amount(action)))
      : null;
  return !isMerged && isOwn(action, underlying, "transfer")
    ? termsFor(amount(fee), RELAY_FEE)
    : null;
}

function parseOperation(text: string): xdr.Operation {
  try {
    return xdr.Operation.fromXdr(text, "base64");
  } catch {
    throw new Refused(400, UNREADABLE);
  }
}

/** The account that alone signed a call; `null` when somebody else has to sign it too. An authorization with the sender's
credentials would act as the relayer's own wallet. */
function onlySigner([entry, ...others]: xdr.SorobanAuthorizationEntry[]): string | null {
  const credentials = entry?.credentials;
  return others.length === 0 && credentials?.type === "sorobanCredentialsAddressV2"
    ? Address.fromScAddress(credentials.addressV2.address).toString()
    : null;
}

/** Reads a signed operation, or refuses it when the relayer does not send such a thing or is not paid enough for it. */
export function relayedCall(client: SealaryClient, text: string): RelayedCall {
  const operation = parseOperation(text);
  const { body, sourceAccount } = operation;
  if (sourceAccount || body.type !== "invokeHostFunction") throw new Refused(400, UNREADABLE);
  const { auth, hostFunction } = body.invokeHostFunctionOp;
  if (hostFunction.type !== "hostFunctionTypeInvokeContract") throw new Refused(400, UNREADABLE);
  const invocation = hostFunction.invokeContract;
  const contract = Address.fromScAddress(invocation.contractAddress).toString();
  const method = invocation.functionName.toString();

  const account = onlySigner(auth);
  if (contract === client.deployment.accountFactory && method === "create") {
    const [signers] = invocation.args;
    if (!account || !signers || account !== accountAddressOf(signers, client))
      throw new Refused(400, UNREADABLE);
    return { account, operation, terms: "newAccount" };
  }

  /** Every other call goes to the account itself. */
  if (account !== contract) throw new Refused(400, UNREADABLE);
  const args = applyArgs.safeParse(invocation.args.map((arg): unknown => scValToNative(arg)));
  const terms =
    method === "apply" && args.success ? termsOf(client.deployment, account, args.data[0]) : null;
  if (!terms) throw new Refused(400, NOT_RELAYED);
  return { account, operation, terms };
}
