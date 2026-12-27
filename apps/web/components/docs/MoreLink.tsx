import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import type { DocHref } from "@/lib/docs/pages";
import styles from "./DocsHome.module.css";

/** A link with an arrow, under a part of the docs' first page. */
export function MoreLink({ href, children }: { href: DocHref; children: React.ReactNode }) {
  return (
    <Link href={href} className={styles.more}>
      {children} <Icon icon={ArrowRight} size={14} />
    </Link>
  );
}
