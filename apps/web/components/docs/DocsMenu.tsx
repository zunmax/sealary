"use client";

import { usePathname } from "next/navigation";
import { docPlace } from "@/lib/docs/pages";
import { TabPages } from "./TabPages";
import styles from "./DocsMenu.module.css";

/** The pages of the open tab in a column beside the text. Small screens have DocsDrawer instead. */
export function DocsMenu() {
  const { tab } = docPlace(usePathname());
  return (
    <nav className={`scroll ${styles.column}`} aria-label={tab.label}>
      <TabPages tab={tab} />
    </nav>
  );
}
