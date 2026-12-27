import {
  DEPLOYMENT,
  sourceChain,
  type Activity,
  type ActivityKind,
  type PublicActivity,
} from "@sealary/sdk";
import { describeActivity, isPaidFromAside, signedAmount } from "./activity-view";
import { addressLabel } from "./format";
import type { TransferView } from "./stellar/use-transfers";

/** The account that holds the private money, and the wallet the person connected. */
export type WalletId = "account" | "connected";

export type HistoryKind = ActivityKind | "bridged" | "bought" | "gas";

/** One line of a history: a movement of private cUSDC, or of the wallet's public USDC or XLM. */
export type HistoryEntry = {
  id: string;
  kind: HistoryKind;
  /** The one it moved in; a movement between the two is the connected wallet's. */
  wallet: WalletId;
  /** `null` for a movement inside the account. */
  direction: "in" | "out" | null;
  title: string;
  /** Shown after the time, such as how far a payroll run is. */
  detail?: string;
  /** Who got it, for a salary. */
  person?: string;
  /** Unix seconds; `null` when only the ledger is known. */
  at: number | null;
  ledger?: number;
  /** In stroops. */
  amount: bigint;
  /** Empty when the amount did not change the balance shown. */
  sign: "+" | "−" | "";
  unit: "cUSDC" | "USDC" | "XLM";
  hash: string;
  explorer: { name: string; url: string };
  /** Whether an agent paid it with the owner's approval; a payment from an agent's budget has a kind of its own. */
  isByAgent?: boolean;
};

const STELLAR_EXPERT = { name: "Stellar Expert", url: "https://stellar.expert/explorer/testnet" };

/** How far the computer's clock, which dates a transfer when it is sent, may run ahead of Stellar's. */
const CLOCK_SKEW_SECONDS = 600;

type Names = Record<string, string>;

/** What a Sealary account is called on an employer's pages and on an employee's. */
type AccountName = "company account" | "Sealary account";

/** A private account's movements, oldest first. */
export function privateEntries(activity: Activity[], names: Names = {}): HistoryEntry[] {
  return activity.map((a) => {
    const change = signedAmount(a);
    return {
      id: a.id,
      kind: a.kind,
      wallet: "account",
      direction: change > 0n ? "in" : change < 0n || isPaidFromAside(a) ? "out" : null,
      title: describeActivity(a, names),
      person: a.kind === "payroll" ? addressLabel(a.counterparty, names) : undefined,
      at: a.at,
      ledger: a.ledger,
      amount: a.amount,
      sign: change > 0n ? "+" : change < 0n ? "−" : "",
      unit: "cUSDC",
      hash: a.txHash,
      explorer: STELLAR_EXPERT,
    };
  });
}

/** `isInternal` marks a movement between parts of the wallet that its balances show as one. */
function describePublic(
  a: PublicActivity,
  own: OwnAddresses,
  names: Names,
): { kind: HistoryKind; title: string; isInternal?: boolean } {
  const { accountId, accountName, feeAddress, agents } = own;
  const isSent = a.kind === "sent";
  if (a.kind === "bought") return { kind: "bought", title: "Bought USDC with XLM" };
  if (isSent && a.counterparty === DEPLOYMENT.treasury)
    return { kind: "relay_fee", title: "Relayer fee" };
  if (a.counterparty === DEPLOYMENT.bridge.contract) {
    return {
      kind: "bridged",
      title: `Bridged from ${(a.origin && sourceChain(a.origin.domain)?.name) ?? "another chain"}`,
    };
  }
  if (a.counterparty === DEPLOYMENT.token)
    return isSent
      ? { kind: "deposit", title: "USDC converted to cUSDC" }
      : { kind: "withdraw", title: "cUSDC converted to USDC" };
  if (a.counterparty === feeAddress)
    return {
      kind: "gas",
      title: isSent ? "Added to gas" : "Returned from gas",
      isInternal: true,
    };
  if (a.counterparty === accountId)
    return {
      kind: a.kind,
      title: isSent
        ? `Added to your ${accountName}`
        : `Sent to your wallet from your ${accountName}`,
      isInternal: true,
    };
  if (a.counterparty !== null && agents.has(a.counterparty))
    return {
      kind: "gas",
      title: isSent ? "Network fees for your AI agent" : "Returned from your AI agent",
    };
  const who = addressLabel(a.counterparty, names);
  if (!isSent && a.holder === feeAddress) return { kind: "gas", title: `Gas from ${who}` };
  return { kind: a.kind, title: isSent ? `To ${who}` : `From ${who}` };
}

/** The hashes of the `arrived` transfers that `publicActivity` already shows the payout of. Each payout counts for one. */
function paidOutTransfers(arrived: TransferView[], publicActivity: PublicActivity[]): Set<string> {
  const payouts = publicActivity.filter((a) => a.origin);
  const paidOut = new Set<string>();
  for (const { hash, domain, amount, sentAt } of [...arrived].reverse()) {
    const at = payouts.findIndex(
      (p) =>
        p.origin?.domain === domain &&
        p.origin.amount === BigInt(amount) &&
        p.at >= sentAt - CLOCK_SKEW_SECONDS,
    );
    if (at < 0) continue;
    payouts.splice(at, 1);
    paidOut.add(hash);
  }
  return paidOut;
}

type GasMovements = Pick<OwnAddresses, "feeAddress" | "agents"> & {
  /** Oldest first. */
  publicActivity: PublicActivity[];
  /** The connected wallet, which adds the gas. */
  wallet: string;
  names: Names;
};

/** Everything that moved in the company's gas, newest first. */
export function gasEntries({
  publicActivity,
  wallet,
  names,
  feeAddress,
  agents,
}: GasMovements): HistoryEntry[] {
  const moved = publicActivity.filter((a) => [a.holder, a.counterparty].includes(feeAddress));
  return moved.reverse().map((a): HistoryEntry => {
    /** What the connected wallet and the gas sent each other is listed as the wallet's. */
    const isOwn = a.holder === feeAddress;
    const other = isOwn ? a.counterparty : a.holder;
    const isIncoming = (a.kind === "sent") !== isOwn;
    const who =
      other === wallet
        ? "your wallet"
        : other !== null && agents.has(other)
          ? "your AI agent"
          : addressLabel(other, names);
    return {
      id: a.id,
      kind: isIncoming ? "received" : "sent",
      wallet: "account",
      direction: isIncoming ? "in" : "out",
      title: isIncoming ? `Added from ${who}` : `Sent to ${who}`,
      at: a.at,
      amount: a.amount,
      sign: isIncoming ? "+" : "−",
      unit: a.asset,
      hash: a.txHash,
      explorer: STELLAR_EXPERT,
    };
  });
}

/** Newest first. An entry without a time stays next to the one before it in its own list. */
function newestFirst(lists: HistoryEntry[][]): HistoryEntry[] {
  const placed = lists.flatMap((list) => {
    let at = 0;
    return list.map((entry) => {
      at = entry.at ?? at;
      return { entry, at };
    });
  });
  return placed
    .sort((a, b) => a.at - b.at)
    .map(({ entry }) => entry)
    .reverse();
}

type OwnAddresses = {
  /** The address of the private balance. */
  accountId: string;
  accountName: AccountName;
  /** The fee wallet. */
  feeAddress: string;
  /** The wallets of the company's AI agents, which hold XLM for their network fees. */
  agents: Set<string>;
};

type WalletMovements = OwnAddresses & {
  activity: Activity[];
  publicActivity: PublicActivity[];
  /** Newest first. */
  transfers: TransferView[];
  names: Names;
};

/** Everything that moved in a wallet, newest first: its private balance, its public XLM and USDC, and transfers from other
chains that have arrived. */
export function walletHistory({
  activity,
  publicActivity,
  transfers,
  names,
  ...own
}: WalletMovements): HistoryEntry[] {
  /** Shielding and unshielding are in both records, and the private one is kept. */
  const shielded = new Set(
    activity.filter((a) => a.kind === "deposit" || a.kind === "withdraw").map((a) => a.txHash),
  );
  const publicOnly = publicActivity.filter(
    (a) => !(a.counterparty === DEPLOYMENT.token && shielded.has(a.txHash)),
  );

  const arrived = transfers.filter((t) => t.state === "arrived");
  const paidOut = paidOutTransfers(arrived, publicOnly);

  const publicEntries = publicOnly.map((a): HistoryEntry => {
    const { kind, title, isInternal } = describePublic(a, own, names);
    const isIncoming = a.kind !== "sent";
    return {
      id: a.id,
      kind,
      wallet: [own.accountId, own.feeAddress].includes(a.holder) ? "account" : "connected",
      direction: isInternal ? null : isIncoming ? "in" : "out",
      title,
      at: a.at,
      amount: a.amount,
      sign: isInternal ? "" : isIncoming ? "+" : "−",
      unit: a.asset,
      hash: a.txHash,
      explorer: STELLAR_EXPERT,
    };
  });

  /** Horizon can lag behind the delivery, and until it lists the payout only the amount sent is known. */
  const awaitingPayout = arrived
    .filter((t) => !paidOut.has(t.hash))
    .reverse()
    .map((t): HistoryEntry => {
      const chain = sourceChain(t.domain);
      return {
        id: t.hash,
        kind: "bridged",
        wallet: "connected",
        direction: "in",
        title: `Bridged from ${chain?.name}`,
        detail: "before fees",
        at: t.sentAt,
        amount: BigInt(t.amount),
        sign: "+",
        unit: "USDC",
        hash: t.hash,
        explorer: { name: `${chain?.name}'s explorer`, url: chain?.explorerUrl ?? "" },
      };
    });

  return newestFirst([privateEntries(activity, names), publicEntries, awaitingPayout]);
}
