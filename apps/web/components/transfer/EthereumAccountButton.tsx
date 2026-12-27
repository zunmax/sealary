import Image from "next/image";
import { shortAddress } from "@/lib/format";
import type { EthereumConnection } from "@/lib/ethereum-wallets";
import styles from "./EthereumAccountButton.module.css";

type EthereumAccountButtonProps = {
  connected: NonNullable<EthereumConnection["connected"]>;
  disabled: boolean;
  onClick: () => void;
};

/** The connected Ethereum wallet, as the button that changes it. */
export function EthereumAccountButton({
  connected: { wallet, account },
  disabled,
  onClick,
}: EthereumAccountButtonProps) {
  return (
    <button
      type="button"
      className={`btn btn-sm swap ${styles.account}`}
      aria-label={`Change Ethereum wallet, now ${wallet.name} ${account}`}
      title={account}
      disabled={disabled}
      onClick={onClick}
    >
      <Image src={wallet.icon} alt="" width={16} height={16} unoptimized />
      <span className="num">{shortAddress(account)}</span>
    </button>
  );
}
