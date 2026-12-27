"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { Wordmark } from "@/components/shell/Wordmark";
import { Icon } from "@/components/ui/Icon";
import { DOC_TABS, docPlace, firstPage } from "@/lib/docs/pages";
import { DocsDrawer } from "./DocsDrawer";
import { DocsSearch } from "./DocsSearch";
import styles from "./DocsHeader.module.css";

/** The bar over every docs page: the search, and below it one tab for each kind of reader, or the menu on small screens. */
export function DocsHeader() {
  const { tab: current } = docPlace(usePathname());
  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Wordmark />
        <DocsSearch />
        <div className={styles.end}>
          <Link href="/verify" className={styles.link}>
            Verify a payment
          </Link>
          <ThemeToggle />
          <Link href="/employer" className="btn btn-shine btn-sm">
            Launch app
          </Link>
        </div>
      </div>
      <nav className={styles.tabs} aria-label="Parts of the docs">
        {DOC_TABS.map((tab) => (
          <Link
            key={tab.label}
            href={firstPage(tab)}
            aria-current={tab === current ? "true" : undefined}
          >
            <Icon icon={tab.icon} size={16} />
            {tab.label}
          </Link>
        ))}
      </nav>
      <DocsDrawer />
    </header>
  );
}
