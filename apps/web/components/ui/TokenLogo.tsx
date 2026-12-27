import Image from "next/image";
import styles from "./TokenLogo.module.css";

/** cUSDC is USDC in its private form, so it has the same coin, with a ring around it. */
const LOGOS = {
  USDC: "/tokens/usdc.svg",
  cUSDC: "/tokens/usdc.svg",
  XLM: "/tokens/xlm.svg",
} as const;

type TokenLogoProps = {
  token: keyof typeof LOGOS;
  size: number;
  /** The logo of the network the token is on, shown on the corner. */
  networkLogo?: string;
};

/** A token's own logo; decorative, so the text beside it names the token. */
export function TokenLogo({ token, size, networkLogo }: TokenLogoProps) {
  return (
    <span className={styles.logo} style={{ "--size": `${size}px` } as React.CSSProperties}>
      <Image
        className={token === "cUSDC" ? styles.ringed : undefined}
        src={LOGOS[token]}
        alt=""
        width={size}
        height={size}
      />
      {networkLogo && (
        <span key={networkLogo} className={`swap ${styles.badge}`}>
          <Image src={networkLogo} alt="" width={16} height={16} />
        </span>
      )}
    </span>
  );
}
