import {
  SignatureMismatch,
  accountAuth,
  feeWallet,
  friendbot,
  join,
  paymentCodeText,
  relayJoin,
  relayNewAccount,
  setUpAccount,
  signPaymentCode,
  walletBalances,
  withFeeWallet,
  type AccountSecrets,
  type Actor,
  type SealaryClient,
} from "@sealary/sdk";
import type { xdr } from "@stellar/stellar-sdk";
import type { Signer } from "stellar-confidential-token-sdk";
import { RELAYER_URL } from "./config";
import { prover } from "./provers";
import type { Session } from "./session";
import { walletMessageSigner } from "./wallet";

const POLL_MS = 1_500;
const MAX_POLLS = 20;

/** Waits until something new can be read: the servers behind the RPC learn of it seconds after each other. */
async function arrival(isThere: () => Promise<boolean>): Promise<void> {
  for (let poll = 0; poll < MAX_POLLS; poll++) {
    if (await isThere()) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error("Stellar testnet is slow right now. Try again in a minute.");
}

/** What a company's wallet needs to start, in stroops of XLM: the 10 XLM that its fee wallet gets first, and a margin. */
const COMPANY_START_XLM = 110_000_000n;

/** Gets free test XLM for the wallet at `address` when it does not exist on Stellar yet or has less than `needed` stroops of
XLM to spare. */
export async function ensureFunded(
  client: SealaryClient,
  address: string,
  progress: (step: string) => void,
  needed = 0n,
): Promise<void> {
  const canPay = async () => {
    const { isFunded, spareXlm } = await walletBalances(client, address);
    return isFunded && spareXlm >= needed;
  };
  if (await canPay()) return;
  progress("Getting test XLM");
  await friendbot(client.network, address);
  await arrival(canPay);
}

/** Makes sure that a company's account exists. Its fee wallet pays for that and for all that follows, so `wallet` is asked to
approve the XLM for it. */
export async function ensureCompanyAccount(
  client: SealaryClient,
  wallet: Signer,
  secrets: AccountSecrets,
  progress: (step: string) => void,
): Promise<void> {
  const { address } = secrets;
  progress("Looking for your account");
  if (await client.isRegistered(address)) return;
  await ensureFunded(client, wallet.publicKey, progress, COMPANY_START_XLM);
  progress("Creating your account");
  const own = { signer: wallet, account: address, auth: accountAuth(secrets.signing, true) };
  const { signer } = withFeeWallet(client, own, feeWallet(secrets), wallet);
  await setUpAccount(client, signer, secrets, await prover("register"));
  await arrival(() => client.isRegistered(address));
}

/** Makes sure that the private account of an employee exists, without their connected wallet. The relayer creates it for
free, because `claim` brings a salary to it, unless a `gasPayer` is given: the actor whose gas pays instead. */
export async function ensureEmployeeAccount(
  client: SealaryClient,
  secrets: AccountSecrets,
  claim: xdr.ScVal,
  gasPayer: Actor | null,
  progress: (step: string) => void,
): Promise<void> {
  const { address } = secrets;
  progress("Looking for your account");
  if (await client.isRegistered(address)) return;
  progress("Creating your account");
  const proving = await prover("register");
  if (gasPayer) await setUpAccount(client, gasPayer.signer, secrets, proving);
  else await relayNewAccount(client, RELAYER_URL, secrets, claim, proving);
  await arrival(() => client.isRegistered(address));
}

/** Makes sure that the wallet of `secrets` joined Sealary, without which it can claim no salary. The relayer sends its signed
payment code for free, unless `payer` is the wallet itself, which then pays the network fee. */
export async function ensureJoined(
  { client, readJoined }: Pick<Session, "client" | "readJoined">,
  secrets: AccountSecrets,
  payer: Signer | "relayer",
  progress: (step: string) => void,
): Promise<void> {
  const { owner, accountRoot } = secrets;
  progress("Looking for your setup");
  const known = (await readJoined()).codes[owner];
  if (known) {
    /** Signing in does not wait for the list, so this can be the first look at the code that the wallet joined with. */
    if (known.code !== paymentCodeText(accountRoot)) throw new SignatureMismatch();
    return;
  }
  progress("Check your wallet");
  const signed = await signPaymentCode(client, walletMessageSigner(owner), secrets);
  if (payer === "relayer") {
    progress("Setting up your pay");
    await relayJoin(RELAYER_URL, signed);
  } else {
    await ensureFunded(client, owner, progress);
    progress("Check your wallet");
    await join(client, payer, signed);
  }
  await arrival(async () => (await readJoined()).codes[owner] !== undefined);
}
