"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CaretRight, SignOut } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { pageLabel, sideLabel, sideOf } from "@/lib/nav";
import { useSession } from "@/lib/stellar/session";
import { SealMark } from "./SealMark";
import { ThemeToggle } from "./ThemeToggle";
import styles from "./TopBar.module.css";

/** The bar over every app page: where you are, the network Sealary runs on, and the theme switch. */
export function TopBar() {
  const pathname = usePathname();
  const { address, disconnect } = useSession();
  const side = sideOf(pathname);
  const page = pageLabel(pathname);
  return (
    <header className={styles.bar}>
      <Link href="/" className={styles.home} aria-label="Sealary home">
        <SealMark className={styles.mark} />
      </Link>
      <nav aria-label="Breadcrumb">
        <ol className={styles.crumbs}>
          <li>
            <Link href={`/${side}`}>{sideLabel[side]}</Link>
          </li>
          {page && (
            <li aria-current="page">
              <Icon icon={CaretRight} size={12} />
              {page}
            </li>
          )}
        </ol>
      </nav>
      <div className={styles.end}>
        {/** A new tab, because leaving the app locks the account. */}
        <Link href="/docs" target="_blank" prefetch={false} className={styles.docs}>
          Docs
        </Link>
        <span className={styles.network}>Testnet</span>
        <ThemeToggle />
        {address && (
          <button
            type="button"
            className={`btn btn-quiet btn-icon ${styles.disconnect}`}
            aria-label="Disconnect wallet"
            title="Disconnect wallet"
            onClick={() => void disconnect()}
          >
            <Icon icon={SignOut} size={18} />
          </button>
        )}
      </div>
    </header>
  );
}
