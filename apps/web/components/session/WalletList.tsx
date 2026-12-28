"use client";

import { useCallback, useState } from "react";
import { Wallet, Warning } from "@phosphor-icons/react/ssr";
import { SealMark } from "@/components/shell/SealMark";
import { Icon } from "@/components/ui/Icon";
import type { PickerWallet } from "@/components/ui/picker-wallet";
import { RetryButton } from "@/components/ui/RetryButton";
import { WalletPicker } from "@/components/ui/WalletPicker";
import { useSession } from "@/lib/stellar/session";
import type { useAction } from "@/lib/stellar/use-action";
import { useLatestRead } from "@/lib/stellar/use-latest-read";
import { listWallets } from "@/lib/stellar/wallet";

/** Installed wallets first; the others link to where they can be installed. */
async function readWallets(): Promise<PickerWallet[]> {
  const installedFirst = (await listWallets()).toSorted(
    (a, b) => Number(b.isAvailable) - Number(a.isAvailable),
  );
  return installedFirst.map(({ id, name, icon, url, isAvailable }) => ({
    id,
    name,
    icon,
    installUrl: isAvailable ? undefined : url,
  }));
}

/** The supported Stellar wallets, installed ones first; choosing one connects it through `action`. */
export function WalletList({
  action,
  close,
}: {
  action: ReturnType<typeof useAction>;
  close: React.ReactNode;
}) {
  const { connect } = useSession();
  const [wallets, setWallets] = useState<PickerWallet[]>([]);
  const [hasFailed, setHasFailed] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const fail = useCallback(() => setHasFailed(true), []);
  /** Also reads again when the reader comes back to this tab, for example after installing a wallet. */
  const reread = useLatestRead(readWallets, setWallets, fail);

  const choose = (id: string) => {
    setPending(id);
    void action.run(async () => connect(id)).then(() => setPending(null));
  };

  return (
    <WalletPicker
      titleId="account-title"
      title="Connect a wallet"
      actions={close}
      wallets={wallets}
      empty={
        <>
          <Icon icon={hasFailed ? Warning : Wallet} size={28} />
          <span>
            {hasFailed
              ? "The wallet list could not load. If trying again does not help, reload this page."
              : "Looking for wallets in this browser"}
          </span>
          {hasFailed && <RetryButton className="btn btn-sm" onRetry={reread} />}
        </>
      }
      placeholder={<SealMark />}
      pending={pending}
      error={action.error}
      onChoose={choose}
    />
  );
}
