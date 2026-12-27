"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { docEntry, type DocTab } from "@/lib/docs/pages";
import styles from "./TabPages.module.css";

/** Links to every page of one tab, under the names of their groups. */
export function TabPages({ tab, onOpen }: { tab: DocTab; onOpen?: () => void }) {
  const pathname = usePathname();
  return tab.groups.map((group) => (
    <div key={group.label ?? tab.label} className={styles.group}>
      {group.label && <p>{group.label}</p>}
      {group.pages.map((href) => {
        const { label, icon } = docEntry(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            onClick={onOpen}
          >
            <Icon icon={icon} size={16} />
            {label}
          </Link>
        );
      })}
    </div>
  ));
}
