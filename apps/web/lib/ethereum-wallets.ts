"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { connectSource, sharedAccounts, type EthereumProvider } from "@sealary/sdk";
import { z } from "zod";
import { useStored } from "./use-stored";

/** An Ethereum wallet installed in this browser; `id` is its reverse domain name, such as `io.metamask`. */
type EthereumWallet = { id: string; name: string; icon: string; provider: EthereumProvider };

/** The event a wallet announces itself with. Any script on the page can send one. */
const announcement = z.object({
  detail: z.object({
    info: z.object({ rdns: z.string(), name: z.string(), icon: z.string() }),
    provider: z.custom<EthereumProvider>(
      (provider) => z.object({ request: z.function() }).safeParse(provider).success,
    ),
  }),
});

/** Holds the id of the connected wallet, so a reload finds it again. */
const CHOSEN_KEY = "sealary:ethereum-wallet";

let wallets: EthereumWallet[] = [];
const none: EthereumWallet[] = [];

/** Wallets announce themselves when a page asks (EIP-6963), so several can be installed side by side. */
function subscribe(onChange: () => void) {
  const onAnnounce = (event: Event) => {
    const announced = announcement.safeParse(event).data;
    if (!announced) return;
    const { info, provider } = announced.detail;
    if (wallets.some((wallet) => wallet.id === info.rdns)) return;
    wallets = [...wallets, { id: info.rdns, name: info.name, icon: info.icon, provider }];
    onChange();
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
}

export type EthereumConnection = {
  wallets: EthereumWallet[];
  /** The wallet in use and the account it shares; `null` when none is connected. */
  connected: { wallet: EthereumWallet; account: string } | null;
  /** True while a wallet chosen on an earlier visit says whether it still shares an account. */
  isRestoring: boolean;
  connect(id: string): Promise<void>;
  disconnect(): void;
};

/** The Ethereum wallet connected on the Wallet page and the account it shares now, for code outside a component. */
export async function connectedEthereumWallet(): Promise<EthereumConnection["connected"]> {
  /** Wallets answer the request before `subscribe` returns. */
  subscribe(() => undefined)();
  const wallet = wallets.find((w) => w.id === localStorage.getItem(CHOSEN_KEY));
  if (!wallet) return null;
  const [account] = await sharedAccounts(wallet.provider);
  return account ? { wallet, account } : null;
}

/** The Ethereum wallet that pays for transfers from other chains. It follows the account picked in the wallet itself. */
export function useEthereumConnection(): EthereumConnection {
  const installed = useSyncExternalStore(
    subscribe,
    () => wallets,
    () => none,
  );
  const [chosenId, setChosenId] = useStored(CHOSEN_KEY);
  const wallet = installed.find((w) => w.id === chosenId) ?? null;
  const provider = wallet?.provider;
  /** The account is kept with its provider, so one wallet's account is never taken for another's. */
  const [shared, setShared] = useState<{
    provider: EthereumProvider;
    account: string | null;
  } | null>(null);
  const account = shared && shared.provider === provider ? shared.account : undefined;
  const latestConnect = useRef(0);

  useEffect(() => {
    if (!provider) return;
    let isLive = true;
    const use = (accounts: string[]) => {
      if (isLive) setShared({ provider, account: accounts[0] ?? null });
    };
    sharedAccounts(provider).then(use, () => use([]));
    provider.on("accountsChanged", use);
    return () => {
      isLive = false;
      provider.removeListener("accountsChanged", use);
    };
  }, [provider]);

  const connect = async (id: string) => {
    const chosen = wallets.find((w) => w.id === id);
    if (!chosen) throw new Error("This wallet is no longer available. Reload the page.");
    const attempt = ++latestConnect.current;
    const next = await connectSource(chosen.provider);
    /** A wallet may answer long after its window was left, when another one is already in use. */
    if (attempt !== latestConnect.current) throw new Error("Another wallet was chosen.");
    setShared({ provider: chosen.provider, account: next });
    setChosenId(id);
  };

  const disconnect = () => {
    latestConnect.current++;
    /** Not every wallet can withdraw a page's access; Sealary forgets the wallet either way. */
    provider
      ?.request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] })
      .catch(() => undefined);
    setShared(null);
    setChosenId(null);
  };

  return {
    wallets: installed,
    connected: wallet && account ? { wallet, account } : null,
    isRestoring: wallet !== null && account === undefined,
    connect,
    disconnect,
  };
}
