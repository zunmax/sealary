import {
  FEE_RESERVE,
  ensureUsdcTrustline,
  feeWalletActor,
  relayUsdc,
  sendPublic,
  spareFees,
  walletActor,
  type PublicAsset,
} from "@sealary/sdk";
import { formatStroops } from "./format";
import { hasGas } from "./gas-balance";
import type { Side } from "./nav";
import type { Progress } from "./payroll-run";
import { ensureFunded } from "./stellar/ensure-account";
import { relayed, type FeePayer } from "./stellar/relayer";
import type { ReadySession } from "./stellar/session";
import { sendPrivate } from "./wallet-actions";

/** One balance that money can be sent from. */
export type Balance = {
  /** The public ones go by the names that the agent tools use. */
  id: "wallet_usdc" | "wallet_xlm" | "account_usdc" | "account_xlm" | "gas_xlm" | "private_usdc";
  name: string;
  /** Where the balance is, short enough for the coin button. */
  place: string;
  /** What to know about the balance before choosing it. */
  detail: string;
  token: "cUSDC" | PublicAsset;
  /** The address that holds it. */
  holder: string;
  /** All that can leave, in stroops; `null` until read. */
  available: bigint | null;
  /** Money that arrived and was not made spendable, in stroops, which only the relayer can send along. */
  arrived?: bigint;
  help: string;
  /** Whether the relayer can send it, for free or for its fee in the same token. */
  canRelay: boolean;
  /** Whether its holder has XLM for the network fee. */
  hasGas: boolean;
  /** The connected wallet's address, when this balance can go to it. */
  own?: string;
  /** The person's other addresses that a transfer from here would connect with them on Stellar, and the words for that. */
  link?: { addresses: string[]; warning: string };
  send(to: string, amount: bigint, progress: Progress, payer: FeePayer): Promise<void>;
};

/** All of `balance` that `payer` can send, in stroops, before any fee; `null` until read. */
export const sendable = (
  { available, arrived = 0n }: Pick<Balance, "available" | "arrived">,
  payer: FeePayer,
): bigint | null => (available === null || payer === "gas" ? available : available + arrived);

/** What sending `balance` to `to` gives away about the person; `null` when it is nothing. */
export const linkWarning = ({ link }: Balance, to: string): string | null =>
  link?.addresses.includes(to) ? link.warning : null;

/** Whether there is any money in `balance`. */
export const hasMoney = ({ available, arrived = 0n }: Balance): boolean =>
  available !== null && available + arrived > 0n;

const SHOWN = "Anyone can see the amount and the address on Stellar.";
const VISIBLE = "Visible on Stellar";

/** The private cUSDC of the person's own account. */
export const privateUsdc = (session: ReadySession): Balance => ({
  id: "private_usdc",
  name: "Private USDC",
  place: "Private USDC",
  detail: "Hidden on Stellar",
  token: "cUSDC",
  holder: session.accountId,
  available: session.state?.spendable.v ?? null,
  arrived: session.state?.receiving.v,
  help: "Only you, the recipient and your accountants see the amount. The proof takes about half a minute.",
  canRelay: true,
  hasGas: hasGas(session.feeBalance),
  send: (to, amount, progress, payer) => sendPrivate(session, to, amount, payer, progress),
});

/** The holders of public money: the Sealary account, the connected wallet and the fee wallet. */
type PublicHolder = "account" | "connected" | "gas";

/** The public money of each holder, its main balance first. A company's wallet pays for its account in public, but nothing
on Stellar connects an employee's wallet to theirs until money moves between the two. */
export function publicBalances(
  session: ReadySession,
  side: Side,
): Record<PublicHolder, [Balance, ...Balance[]]> {
  const { client, signer, address, accountId, actor, secrets } = session;
  const { balances, feeBalance, accountBalances } = session;
  const isEmployer = side === "employer";
  const fees = feeWalletActor(client, secrets);
  const linkTo = (addresses: string[], warning: string) =>
    isEmployer ? undefined : { addresses, warning };
  const toWallet = {
    own: address,
    link: linkTo(
      [address],
      "Sending it to your connected wallet shows on Stellar that this account is yours.",
    ),
  };
  const fromConnected = linkTo(
    [accountId, fees.account],
    "Sending it from your connected wallet shows on Stellar that your Sealary account is yours.",
  );
  const fromWallet =
    (asset: PublicAsset): Balance["send"] =>
    async (to, amount, progress) => {
      progress("Waiting for your wallet");
      await sendPublic(client, walletActor(signer), asset, to, amount);
    };
  const approved = `${SHOWN} Your wallet asks you to approve.`;

  return {
    account: [
      {
        id: "account_usdc",
        name: "Unshielded USDC",
        place: "Unshielded",
        detail: VISIBLE,
        token: "USDC",
        holder: accountId,
        available: accountBalances?.USDC ?? null,
        help: `Sends USDC that you ${isEmployer ? "converted back" : "unshielded"}. ${SHOWN}`,
        canRelay: true,
        hasGas: hasGas(feeBalance),
        ...toWallet,
        send: async (to, amount, progress, payer) => {
          if (to === address) {
            await ensureFunded(client, address, progress);
            progress("Checking the USDC trustline");
            await ensureUsdcTrustline(client, signer);
          }
          progress("Sending");
          if (payer === "gas") await sendPublic(client, actor, "USDC", to, amount);
          else await relayUsdc(relayed(session), to, amount, payer === "free");
        },
      },
      {
        id: "account_xlm",
        name: "XLM in your account",
        place: "Your account",
        detail: VISIBLE,
        token: "XLM",
        holder: accountId,
        available: accountBalances?.XLM ?? null,
        help: SHOWN,
        canRelay: false,
        hasGas: hasGas(feeBalance),
        ...toWallet,
        send: async (to, amount, progress) => {
          progress("Sending");
          await sendPublic(client, actor, "XLM", to, amount);
        },
      },
    ],
    connected: [
      {
        id: "wallet_usdc",
        name: "Public USDC",
        place: "Public USDC",
        detail: VISIBLE,
        token: "USDC",
        holder: address,
        available: balances?.usdc ?? null,
        help: approved,
        canRelay: false,
        hasGas: true,
        link: fromConnected,
        send: fromWallet("USDC"),
      },
      {
        id: "wallet_xlm",
        name: "XLM in your wallet",
        place: "Your wallet",
        detail: VISIBLE,
        token: "XLM",
        holder: address,
        available: balances?.spareXlm ?? null,
        help: approved,
        canRelay: false,
        hasGas: true,
        link: fromConnected,
        send: fromWallet("XLM"),
      },
    ],
    gas: [
      {
        id: "gas_xlm",
        name: "Gas",
        place: "Gas",
        detail: `${formatStroops(FEE_RESERVE)} always stays`,
        token: "XLM",
        holder: fees.account,
        available: feeBalance === null ? null : spareFees(feeBalance),
        help: `${SHOWN} ${formatStroops(FEE_RESERVE)} XLM always stays.${isEmployer ? " Your wallet is asked for more when it runs low." : ""}`,
        canRelay: false,
        hasGas: true,
        ...toWallet,
        send: async (to, amount, progress) => {
          progress("Sending");
          await sendPublic(client, fees, "XLM", to, amount);
        },
      },
    ],
  };
}

/** The balances an agent is told about even while they are empty. */
const ALWAYS_LISTED: ReadonlySet<Balance["id"]> = new Set(["wallet_usdc", "wallet_xlm"]);

/** Every public balance of the person. Those most companies never have are left out while they are empty. */
export const balancesOf = (session: ReadySession, side: Side): Balance[] =>
  Object.values(publicBalances(session, side))
    .flat()
    .filter(({ id, available }) => ALWAYS_LISTED.has(id) || (available ?? 0n) > 0n);
