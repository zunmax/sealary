"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { mobileTabs, moreItems, sideOf } from "@/lib/nav";
import styles from "./MobileTabs.module.css";

export function MobileTabs() {
  const pathname = usePathname();
  const tabs = mobileTabs[sideOf(pathname)];
  const isInMore = moreItems.some((item) => item.href === pathname);
  return (
    <nav
      className={styles.tabs}
      aria-label="Main"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((tab) => {
        const isCurrent = pathname === tab.href || (tab.href === "/employer/more" && isInMore);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={styles.tab}
            aria-current={isCurrent ? "page" : undefined}
          >
            <Icon icon={tab.icon} size={22} />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
