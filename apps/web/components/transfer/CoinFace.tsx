import { TokenLogo } from "@/components/ui/TokenLogo";
import styles from "./TransferLegs.module.css";

export type Coin = {
  token: React.ComponentProps<typeof TokenLogo>["token"];
  /** The network or the balance it is in, on a second line. */
  place?: string;
  networkLogo?: string;
};

/** A coin beside an amount: its logo, its name and where it is. */
export function CoinFace({ token, place, networkLogo }: Coin) {
  if (!place)
    return (
      <>
        <TokenLogo token={token} size={22} />
        {token}
      </>
    );
  return (
    <span key={`${token}-${place}`} className={`swap ${styles.coin}`}>
      <TokenLogo token={token} size={30} networkLogo={networkLogo} />
      <span>
        <b>{token}</b>
        <span className={styles.place}>{place}</span>
      </span>
    </span>
  );
}
