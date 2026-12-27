import Link from "next/link";
import { SealMark } from "./SealMark";
import styles from "./Wordmark.module.css";

export function Wordmark() {
  return (
    <Link href="/" className={styles.wordmark}>
      <SealMark className={styles.mark} />
      Sealary
    </Link>
  );
}
