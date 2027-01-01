"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import {
  AccountClient,
  AccountEngine,
  DEPLOYMENT,
  RelayedActivity,
  accountAuth,
  agentWallets,
  auditorSecret,
  contractBalances,
  emptyPublicActivityLog,
  feeCredit,
  feeWallet,
  freeTransactions,
  ownAuditor,
  SealedStateStore,
  storageKey,
  syncActivity,
  syncJoined,
  syncPublicActivity,
  unlockAccount,
  walletBalances,
  withFeeWallet,
  type AccountSecrets,
  type Activity,
  type Actor,
  type History,
  type JoinedLog,
  type PublicActivity,
  type PublicActivityLog,
  type PublicAsset,
  type SealaryClient,
  type WalletBalances,
} from "@sealary/sdk";
import type { AccountState, OnChainAccount, Signer } from "stellar-confidential-token-sdk";
import { agreedActivity } from "@/lib/agreed-activity";
import { sideOf } from "@/lib/nav";
import { useStored } from "@/lib/use-stored";
import {
  assertTestnet,
  connect as requestConnect,
  disconnect as forgetWallet,
  rememberedAddress,
  walletBrand,
  walletMessageSigner,
  walletSigner,
  type WalletBrand,
} from "./wallet";
import { RELAYER_URL } from "./config";
import { explain } from "./errors";
import { openHistory } from "./history";
import { loadJoined, saveJoined } from "./joined-store";
import { activityStore } from "./sealed-stores";
import { WATCH_MS, useLatestRead } from "./use-latest-read";

export type WalletStatus = "loading" | "disconnected" | "connected";

export type Session = {
  client: SealaryClient;
  history: History;
  status: WalletStatus;
  /** The connected wallet (G-address): holds public USDC and XLM. */
  address: string | null;
  /** The connected wallet app, such as Varial or xBull. */
  wallet: WalletBrand | null;
  signer: Signer | null;
  /** The address of the Sealary account (C-address), known from the keys before the account exists; `null` while locked. */
  accountId: string | null;
  /** Public XLM and USDC of the wallet; `null` until read. */
  balances: WalletBalances | null;
  /** The Sealary account on the token: `undefined` while locked or until read, `null` when there is none yet. An employee
  has none until they add their first salary. */
  account: OnChainAccount | null | undefined;
  /** Everyone who joined Sealary, and the reading keys that companies passed on; `null` until read, and for accountants, who
  need neither. */
  joined: JoinedLog | null;
  /** Whether Stellar shows that the wallet and the Sealary account belong together, or the owner agreed that it will; `null`
  while locked or until read. */
  isLinked: boolean | null;
  /** Whether moving money needs an ML-DSA signature; `null` without an account or until read. */
  isPostQuantum: boolean | null;
  /** Keys derived from the wallet signature; held in memory only, gone on reload. */
  secrets: AccountSecrets | null;
  /** Acts as the Sealary account, which signs in this browser while its fee wallet pays. When that runs low, a company's
  wallet is asked for more XLM, and an employee has to add some. `null` while locked and for a company without an account. */
  actor: Actor | null;
  engine: AccountEngine | null;
  /** Private balances, synced from chain events after unlocking. */
  state: AccountState | null;
  activity: Activity[];
  /** XLM and USDC movements of the wallet, its Sealary account and their fee wallet, oldest first; empty until read. */
  publicActivity: PublicActivity[];
  /** Whether `publicActivity` was read, so that an empty one means that nothing moved. */
  isPublicActivityRead: boolean;
  /** Why the public movements in the history could not be read the last time, in plain words. */
  historyError: string | null;
  /** XLM, in stroops, in the fee wallet that pays for the Sealary account; `null` until read. */
  feeBalance: bigint | null;
  /** How much lower the next shielding fees are, in stroops, because of the salaries the account paid; `null` until read. */
  shieldCredit: bigint | null;
  /** How many transactions the relayer still sends for free; `null` without an account, until read, and while the relayer
  does not answer. */
  freeTransactions: number | null;
  /** Public XLM and USDC held by the Sealary account itself; `null` until read. */
  accountBalances: Record<PublicAsset, bigint> | null;
  /** Every wallet that this company's AI agents can have; empty while locked. */
  agents: Set<string>;
  /** Why the last refresh failed, in plain words. */
  syncError: string | null;
  /** Connects wallet `walletId` (a kit module id, such as `xbull`) and checks it is on testnet. */
  connect(walletId: string): Promise<void>;
  disconnect(): Promise<void>;
  /** Asks the wallet to sign the sign-in message, twice when nothing that was read can confirm the keys, and returns them.
  `onSigned` runs after each signature, while the keys are still being rebuilt. */
  unlock(onSigned?: () => void): Promise<AccountSecrets>;
  /** Reads what is new in `joined` and returns all of it. */
  readJoined(): Promise<JoinedLog>;
  /** Re-reads balances and, when unlocked, private state and all activity. */
  refresh(): Promise<unknown>;
};

/** A session whose keys are unlocked. An accountant has one without an account of their own. */
export type UnlockedSession = Session & { address: string; secrets: AccountSecrets };

export const isUnlocked = (session: Session): session is UnlockedSession =>
  session.address !== null && session.secrets !== null;

/** An unlocked session that can move money. An employee's account does not exist until their first salary goes into it. */
export type ReadySession = UnlockedSession & {
  signer: Signer;
  accountId: string;
  actor: Actor;
  engine: AccountEngine;
};

export const isReady = (session: Session): session is ReadySession =>
  isUnlocked(session) &&
  [session.signer, session.accountId, session.actor, session.engine].every(Boolean);

/** The private balance. It is read right after unlocking, so it is missing only for a moment or when that read failed. */
export function privateBalance({ state, syncError }: Session): AccountState {
  if (!state)
    throw new Error(
      syncError ?? "Your private balance is still being read. Try again in a moment.",
    );
  return state;
}

/** One refresh's reads; `unlocked` is `null` while locked. */
type Snapshot = Pick<Session, "account" | "isPostQuantum"> & {
  balances: WalletBalances;
  unlocked:
    | ({ state: AccountState; activity: Activity[] } & Pick<
        Session,
        "feeBalance" | "shieldCredit" | "freeTransactions" | "accountBalances"
      >)
    | null;
  /** Why reading private balances and activity failed; the public reads above still apply. */
  unlockedError: string | null;
};

const SessionContext = createContext<Session | null>(null);

const NO_MOVEMENTS: PublicActivity[] = [];

/** Tells the other tabs of this browser that the wallet was disconnected. */
const DISCONNECT_CHANNEL = "sealary:disconnect";

/** Where this browser notes that the owner agreed to pay for the account with their wallet, which shows that both are theirs. */
export const linkConsentKey = (secrets: AccountSecrets) => storageKey(secrets, "link-consent");

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [history] = useState(openHistory);
  const { client } = history;
  const [status, setStatus] = useState<WalletStatus>("loading");
  const [address, setAddress] = useState<string | null>(null);
  const [wallet, setWallet] = useState<WalletBrand | null>(null);
  const [balances, setBalances] = useState<WalletBalances | null>(null);
  const [account, setAccount] = useState<OnChainAccount | null | undefined>(undefined);
  const [joined, setJoined] = useState<JoinedLog | null>(null);
  const [joinedError, setJoinedError] = useState<string | null>(null);
  const [isPostQuantum, setIsPostQuantum] = useState<boolean | null>(null);
  const [secrets, setSecrets] = useState<AccountSecrets | null>(null);
  const [state, setState] = useState<AccountState | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [publicActivity, setPublicActivity] = useState<PublicActivity[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [feeBalance, setFeeBalance] = useState<bigint | null>(null);
  const [shieldCredit, setShieldCredit] = useState<bigint | null>(null);
  const [freeLeft, setFreeLeft] = useState<number | null>(null);
  const [accountBalances, setAccountBalances] = useState<Record<PublicAsset, bigint> | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  /** The public movements read so far, by the wallet whose transactions they are in, so a refresh asks only for newer ones. */
  const publicLogs = useRef(new Map<string, PublicActivityLog>());

  const signer = useMemo(() => (address ? walletSigner(address) : null), [address]);
  const side = sideOf(usePathname());
  const isEmployer = side === "employer";
  const needsJoined = address !== null && side !== "accountant";
  const agents = secrets ? agentWallets(secrets) : new Set<string>();
  const engine = useMemo(
    () =>
      secrets &&
      new AccountEngine(
        history,
        secrets,
        new SealedStateStore(secrets, DEPLOYMENT.token, localStorage),
      ),
    [history, secrets],
  );
  const relayedActivity = useMemo(
    () => (secrets ? new RelayedActivity(history, secrets.address) : null),
    [history, secrets],
  );
  /** An account asks for ML-DSA signatures from the moment it is created, which for an employee is on their first action. */
  const isSigningPostQuantum = account === null && !isEmployer ? true : isPostQuantum;
  const [linkConsent] = useStored(secrets && linkConsentKey(secrets));
  const isLinked = useMemo(() => {
    if (!secrets) return null;
    if (linkConsent !== null) return true;
    if (!publicActivity) return null;
    const own = [secrets.address, feeWallet(secrets).publicKey()];
    return publicActivity.some(
      ({ holder, counterparty }) =>
        holder === secrets.owner && counterparty !== null && own.includes(counterparty),
    );
  }, [secrets, linkConsent, publicActivity]);
  const actor = useMemo<Actor | null>(() => {
    if (!signer || !secrets || isSigningPostQuantum === null) return null;
    const own = {
      signer,
      account: secrets.address,
      auth: accountAuth(secrets.signing, isSigningPostQuantum),
    };
    /** XLM from an employee's wallet would show on chain whose Sealary account it is, so only they can decide to add it. */
    return withFeeWallet(client, own, feeWallet(secrets), isEmployer && isLinked ? signer : null);
  }, [client, signer, secrets, isSigningPostQuantum, isEmployer, isLinked]);

  /** The wallet in use now, for an unlock that outlives a disconnect to check its keys are still wanted. */
  const connected = useRef<string | null>(null);

  const switchTo = useCallback(async (next: string | null) => {
    connected.current = next;
    setWallet(next ? await walletBrand() : null);
    setAddress(next);
    setStatus(next ? "connected" : "disconnected");
    setBalances(null);
    setAccount(undefined);
    setIsPostQuantum(null);
    setSecrets(null);
    setState(null);
    setActivity([]);
    setPublicActivity(null);
    setHistoryError(null);
    setFeeBalance(null);
    setShieldCredit(null);
    setFreeLeft(null);
    setAccountBalances(null);
    setSyncError(null);
  }, []);

  useEffect(() => {
    let isLive = true;
    rememberedAddress().then(
      (current) => isLive && void switchTo(current),
      () => isLive && void switchTo(null),
    );
    return () => {
      isLive = false;
    };
  }, [switchTo]);

  const read = useCallback(async (): Promise<Snapshot | null> => {
    if (!address) return null;
    const [nextBalances, nextAccount] = await Promise.all([
      walletBalances(client, address),
      secrets ? client.confidentialBalance(secrets.address) : undefined,
    ]);
    const snapshot: Snapshot = {
      balances: nextBalances,
      account: nextAccount,
      isPostQuantum:
        secrets && nextAccount
          ? await new AccountClient(client, secrets.address).isPostQuantum()
          : null,
      unlocked: null,
      unlockedError: null,
    };
    if (!engine || !secrets) return snapshot;
    try {
      const [feeWalletBalances, nextShieldCredit, nextFreeLeft, nextAccountBalances, epoch] =
        await Promise.all([
          walletBalances(client, feeWallet(secrets).publicKey()),
          feeCredit(client, secrets.address),
          /** Someone without an account may be about to join, for which the relayer gets their wallet's address. Naming the
          account in the same minute would tell it whose account this is. */
          nextAccount ? freeTransactions(RELAYER_URL, secrets.address).catch(() => null) : null,
          contractBalances(client, secrets.address),
          nextAccount ? ownAuditor(client, secrets).then((auditor) => auditor.epoch) : 0,
        ]);
      const ownSecrets = Array.from({ length: epoch + 1 }, (_, e) =>
        auditorSecret(secrets.root, e),
      );
      const { log, state: nextState } = await agreedActivity(
        await activityStore.load(secrets),
        (from) => syncActivity(history, engine, secrets.address, address, ownSecrets, from),
        () => engine.sync(),
      );
      /** A browser without room for the activity reads it from Stellar on each visit. */
      await activityStore.save(secrets, log).catch(() => undefined);
      return {
        ...snapshot,
        unlocked: {
          state: nextState,
          activity: log.entries,
          feeBalance: feeWalletBalances.xlm,
          shieldCredit: nextShieldCredit,
          freeTransactions: nextFreeLeft,
          accountBalances: nextAccountBalances,
        },
      };
    } catch (e) {
      return { ...snapshot, unlockedError: explain(e) };
    }
  }, [address, client, engine, history, secrets]);

  const apply = useCallback((snapshot: Snapshot | null) => {
    if (!snapshot) return;
    setBalances(snapshot.balances);
    setAccount(snapshot.account);
    setIsPostQuantum(snapshot.isPostQuantum);
    if (snapshot.unlocked) {
      setState(snapshot.unlocked.state);
      setActivity(snapshot.unlocked.activity);
      setFeeBalance(snapshot.unlocked.feeBalance);
      setShieldCredit(snapshot.unlocked.shieldCredit);
      setFreeLeft(snapshot.unlocked.freeTransactions);
      setAccountBalances(snapshot.unlocked.accountBalances);
    }
    setSyncError(snapshot.unlockedError);
  }, []);

  const fail = useCallback((e: unknown) => setSyncError(explain(e)), []);

  const refreshAccount = useLatestRead(read, apply, fail, WATCH_MS);

  /** Read apart from the balances, which need neither Horizon nor the indexer. */
  const readPublic = useCallback(async (): Promise<PublicActivity[] | null> => {
    if (!address || !secrets || !relayedActivity) return null;
    const publicEntries = async (wallet: string, holders?: string[]) => {
      const log = await syncPublicActivity(
        client,
        wallet,
        publicLogs.current.get(wallet) ?? emptyPublicActivityLog(),
        holders,
      );
      publicLogs.current.set(wallet, log);
      return log.entries;
    };
    const fees = feeWallet(secrets).publicKey();
    const [ofWallet, ofAccount, ofRelayer] = await Promise.all([
      publicEntries(address),
      publicEntries(fees, [fees, secrets.address]),
      relayedActivity.read(),
    ]);
    /** What the wallet and the account sent each other is in both lists; the wallet's is kept. */
    return [
      ...ofWallet,
      ...[...ofAccount, ...ofRelayer].filter((a) => a.counterparty !== address),
    ].sort((a, b) => a.at - b.at);
  }, [address, client, relayedActivity, secrets]);
  const applyPublic = useCallback((next: PublicActivity[] | null) => {
    if (!next) return;
    setPublicActivity(next);
    setHistoryError(null);
  }, []);
  const failPublic = useCallback(
    (e: unknown) =>
      setHistoryError(`The public part of your history could not be read. ${explain(e)}`),
    [],
  );
  const refreshPublic = useLatestRead(readPublic, applyPublic, failPublic, WATCH_MS);

  /** The last complete read, which the next one continues from. */
  const lastJoined = useRef<JoinedLog | null>(null);
  const readJoined = useCallback(async (): Promise<JoinedLog> => {
    const next = await syncJoined(history, lastJoined.current ?? (await loadJoined()));
    const isNewer = next.seen > (lastJoined.current?.seen ?? -1);
    if (next.missing === 0 && isNewer) {
      lastJoined.current = next;
      void saveJoined(next);
    }
    return next;
  }, [history]);

  /** Read apart from the balances, which would otherwise wait for a long list. */
  const readNeededJoined = useCallback(
    async () => (needsJoined ? readJoined() : null),
    [needsJoined, readJoined],
  );
  const applyJoined = useCallback((next: JoinedLog | null) => {
    setJoined(next);
    setJoinedError(null);
  }, []);
  const failJoined = useCallback((e: unknown) => setJoinedError(explain(e)), []);
  const refreshJoined = useLatestRead(readNeededJoined, applyJoined, failJoined, WATCH_MS);

  const refresh = useCallback(
    () => Promise.all([refreshAccount(), refreshPublic(), refreshJoined()]),
    [refreshAccount, refreshPublic, refreshJoined],
  );

  const connect = async (walletId: string) => switchTo(await requestConnect(walletId));

  /** Every open tab holds the keys, so each of them has to forget them. */
  useEffect(() => {
    const channel = new BroadcastChannel(DISCONNECT_CHANNEL);
    channel.onmessage = () => {
      void switchTo(null);
      /** The wallet kit of this tab would otherwise store the address again when another wallet is chosen here. */
      forgetWallet().catch(() => undefined);
    };
    return () => channel.close();
  }, [switchTo]);

  const disconnect = async () => {
    const channel = new BroadcastChannel(DISCONNECT_CHANNEL);
    channel.postMessage(null);
    channel.close();
    await forgetWallet();
    await switchTo(null);
  };

  const unlock: Session["unlock"] = async (onSigned) => {
    if (!address) throw new Error("Connect your wallet first.");
    await assertTestnet();
    const sign = walletMessageSigner(address);
    const signed: typeof sign = async (message) => {
      const signature = await sign(message);
      onSigned?.();
      return signature;
    };
    /** While the code is not read yet, the account on Stellar confirms the keys or the wallet signs once more. */
    const knownCode = joined?.codes[address]?.code;
    const keys = await unlockAccount(client, signed, address, knownCode);
    if (connected.current !== address)
      throw new Error("The wallet was disconnected, so you are not signed in.");
    setSecrets(keys);
    return keys;
  };

  const value: Session = {
    client,
    history,
    status,
    address,
    wallet,
    signer,
    accountId: secrets?.address ?? null,
    balances,
    account,
    joined,
    isLinked,
    isPostQuantum,
    secrets,
    actor,
    engine,
    state,
    activity,
    publicActivity: publicActivity ?? NO_MOVEMENTS,
    isPublicActivityRead: publicActivity !== null,
    historyError,
    feeBalance,
    shieldCredit,
    freeTransactions: freeLeft,
    accountBalances,
    agents,
    syncError: syncError ?? joinedError,
    connect,
    disconnect,
    unlock,
    readJoined,
    refresh,
  };
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside SessionProvider.");
  return session;
}

/** The session behind an `AccountGate`, which shows its children only once the account is ready. */
export function useReadySession(): ReadySession {
  const session = useSession();
  if (!isReady(session)) throw new Error("useReadySession must be used behind an AccountGate.");
  return session;
}

/** The unlocked keys behind an `AccountGate`. An accountant has them without an account of their own. */
export function useSecrets(): AccountSecrets {
  const { secrets } = useSession();
  if (!secrets) throw new Error("useSecrets must be used behind an AccountGate.");
  return secrets;
}
