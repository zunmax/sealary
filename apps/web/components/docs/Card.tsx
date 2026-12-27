import Link from "next/link";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Icon } from "@/components/ui/Icon";
import type { DocHref } from "@/lib/docs/pages";
import styles from "./Guide.module.css";

type CardProps = { href: DocHref; icon: PhosphorIcon; title: string; children: React.ReactNode };

/** One of the <Cards>: a link to a page, with what it is about. */
export function Card({ href, icon, title, children }: CardProps) {
  return (
    <Link href={href} className={styles.card}>
      <Icon icon={icon} size={22} />
      <h3>{title}</h3>
      <p>{children}</p>
    </Link>
  );
}
