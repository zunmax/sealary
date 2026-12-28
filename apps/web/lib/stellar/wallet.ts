import type {
  ISupportedWallet,
  ModuleInterface,
  StellarWalletsKit,
} from "@creit.tech/stellar-wallets-kit";
import { TESTNET, type MessageSigner } from "@sealary/sdk";
import type { Signer } from "stellar-confidential-token-sdk";

class WalletError extends Error {}

/** The kit rejects with `{ code, message }` objects; `-3` means the wallet does not support the call. */
type KitError = { code?: number; message?: string };
const UNSUPPORTED = -3;

/** Runs a kit call and turns its rejection into a {@link WalletError} with a readable message. */
async function walletCall<T>(call: Promise<T>, fallback: string): Promise<T> {
  try {
    return await call;
  } catch (e) {
    if (e instanceof Error) throw e;
    throw new WalletError((e as KitError)?.message || fallback);
  }
}

/** Serves the icon from this site: the kit's icons come from other sites without a Cross-Origin-Resource-Policy header,
which this cross-origin isolated page refuses to load. */
function withIcon(module: ModuleInterface, file: string): ModuleInterface {
  module.productIcon = `/wallets/${file}.png`;
  return module;
}

/** What xBull's extension and the browser in its mobile app add to a page. */
type XBullPage = {
  xBullSDK?: unknown;
  webkit?: { messageHandlers?: { cordova_iab?: unknown } };
};

/** xBull's module says it is always there, because it can open xBull's website instead. A cross-origin isolated page such as
this one gets no answer from that window, so only the extension and the mobile app count. */
function onlyInstalled(xbull: ModuleInterface): ModuleInterface {
  xbull.isAvailable = async () => {
    const { xBullSDK, webkit } = window as unknown as XBullPage;
    return Boolean(xBullSDK ?? webkit?.messageHandlers?.cordova_iab);
  };
  return xbull;
}

let loaded: Promise<typeof StellarWalletsKit> | null = null;

/** The wallet kit, loaded on first use in the browser. It offers only wallets that can sign messages: unlocking derives the
private keys from one message signature, so Ledger, Trezor, Albedo, Rabet and MetaMask cannot be used. */
function walletKit(): Promise<typeof StellarWalletsKit> {
  loaded ??= (async () => {
    const [
      kit,
      varial,
      xbull,
      lobstr,
      hana,
      klever,
      onekey,
      bitget,
      cactus,
      dcent,
      scopuly,
      fordefi,
    ] = await Promise.all([
      import("@creit.tech/stellar-wallets-kit"),
      import("@creit.tech/stellar-wallets-kit/modules/varial"),
      import("@creit.tech/stellar-wallets-kit/modules/xbull"),
      import("@creit.tech/stellar-wallets-kit/modules/lobstr"),
      import("@creit.tech/stellar-wallets-kit/modules/hana"),
      import("@creit.tech/stellar-wallets-kit/modules/klever"),
      import("@creit.tech/stellar-wallets-kit/modules/onekey"),
      import("@creit.tech/stellar-wallets-kit/modules/bitget"),
      import("@creit.tech/stellar-wallets-kit/modules/cactuslink"),
      import("@creit.tech/stellar-wallets-kit/modules/dcent"),
      import("@creit.tech/stellar-wallets-kit/modules/scopuly"),
      import("@creit.tech/stellar-wallets-kit/modules/fordefi"),
    ]);
    kit.StellarWalletsKit.init({
      modules: [
        withIcon(new varial.VarialModule(), "varial"),
        onlyInstalled(withIcon(new xbull.xBullModule(), "xbull")),
        withIcon(new lobstr.LobstrModule(), "lobstr"),
        withIcon(new hana.HanaModule(), "hana"),
        withIcon(new klever.KleverModule(), "klever"),
        withIcon(new onekey.OneKeyModule(), "onekey"),
        withIcon(new bitget.BitgetModule(), "bitget"),
        withIcon(new cactus.CactusLinkModule(), "cactuslink"),
        new dcent.DcentModule(),
        withIcon(new scopuly.ScopulyModule(), "scopuly"),
        withIcon(new fordefi.FordefiModule(), "fordefi"),
      ],
      network: kit.Networks.TESTNET,
    });
    return kit.StellarWalletsKit;
  })();
  /** A failed download is forgotten, so the next attempt loads it again. */
  loaded.catch(() => (loaded = null));
  return loaded;
}

/** The address connected on an earlier visit, without prompting; `null` when none is. */
export async function rememberedAddress(): Promise<string | null> {
  const kit = await walletKit();
  try {
    const { address } = await kit.getAddress();
    /** The getter throws when the saved wallet is one Sealary does not list, so its address cannot be used. */
    return kit.selectedModule ? address : null;
  } catch {
    return null;
  }
}

/** The wallets Sealary supports, with whether each is installed in this browser. */
export async function listWallets(): Promise<ISupportedWallet[]> {
  return (await walletKit()).refreshSupportedWallets();
}

let latestConnect = 0;

/** Makes wallet `id` the active one and returns the address it shares. The address is saved only once the wallet is known
to be on testnet and no other wallet was picked while this one was answering. */
export async function connect(id: string): Promise<string> {
  const [kit, { activeAddress }] = await Promise.all([
    walletKit(),
    import("@creit.tech/stellar-wallets-kit/state"),
  ]);
  const attempt = ++latestConnect;
  kit.setWallet(id);
  const { address } = await walletCall(
    kit.selectedModule.getAddress(),
    "The wallet did not share an address.",
  );
  if (attempt === latestConnect) await assertTestnet();
  if (attempt !== latestConnect) throw new WalletError("Another wallet was chosen.");
  activeAddress.value = address;
  return address;
}

export async function disconnect(): Promise<void> {
  await (await walletKit()).disconnect();
}

/** A wallet's own name and icon, such as Varial's or xBull's. */
export type WalletBrand = { name: string; icon: string };

/** The brand of the connected wallet. */
export async function walletBrand(): Promise<WalletBrand> {
  const { productName, productIcon } = (await walletKit()).selectedModule;
  return { name: productName, icon: productIcon };
}

/** Fails when the wallet reports a network other than testnet; wallets that cannot report theirs are let through. */
export async function assertTestnet(): Promise<void> {
  const kit = await walletKit();
  let passphrase: string;
  try {
    passphrase = (await kit.getNetwork()).networkPassphrase;
  } catch (e) {
    if ((e as KitError)?.code === UNSUPPORTED) return;
    throw new WalletError((e as KitError)?.message || "Could not read the wallet's network.");
  }
  if (passphrase !== TESTNET.passphrase)
    throw new WalletError("Switch your wallet to Testnet, then try again.");
}

/** Fails when the wallet answered with an account other than `address`, as after switching accounts in the wallet. */
function assertSigner(address: string, signerAddress: string | undefined): void {
  if (signerAddress && signerAddress !== address) {
    throw new WalletError(
      "The wallet signed with a different account. Switch it back, or reconnect with the account you want to use.",
    );
  }
}

/** Signs transactions for `address` with the connected wallet. */
export function walletSigner(address: string): Signer {
  return {
    publicKey: address,
    async sign(txXdr) {
      /** The wallet's network can change after connecting; checked before every signature, not only at connect. */
      await assertTestnet();
      const kit = await walletKit();
      const { signedTxXdr, signerAddress } = await walletCall(
        kit.signTransaction(txXdr, { address, networkPassphrase: TESTNET.passphrase }),
        "The transaction was not signed.",
      );
      assertSigner(address, signerAddress);
      return signedTxXdr;
    },
  };
}

/** Wallets return message signatures as hex or base64; anything else is not a signature. */
function signatureBytes(text: string): Uint8Array {
  if (/^[0-9a-f]{128}$/i.test(text))
    return Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    throw new WalletError("The wallet returned a signature Sealary cannot read.");
  }
}

/** Signs SEP-53 messages for `address` with the connected wallet and returns the raw signature bytes. */
export function walletMessageSigner(address: string): MessageSigner {
  return async (message) => {
    const kit = await walletKit();
    const { signedMessage, signerAddress } = await walletCall(
      kit.signMessage(message, { address, networkPassphrase: TESTNET.passphrase }),
      "The message was not signed.",
    );
    assertSigner(address, signerAddress);
    return signatureBytes(signedMessage);
  };
}
