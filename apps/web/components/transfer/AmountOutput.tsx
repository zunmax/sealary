import { lengthStyle } from "./amount-length";
import { CoinFace, type Coin } from "./CoinFace";
import styles from "./TransferLegs.module.css";

/** An amount that follows from the one typed, with its coin. */
export function AmountOutput({ children, ...coin }: Coin & { children: string }) {
  return (
    <>
      <output className={`num ${styles.amount}`} style={lengthStyle(children)}>
        {children}
      </output>
      <span className={styles.token}>
        <CoinFace {...coin} />
      </span>
    </>
  );
}
