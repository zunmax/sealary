import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/ssr";
import { PageHeader } from "@/components/shell/PageHeader";
import { Icon } from "@/components/ui/Icon";
import { moreItems } from "@/lib/nav";
import styles from "./more.module.css";

export const metadata: Metadata = { title: "More" };

export default function MorePage() {
  return (
    <div className="page stagger">
      <PageHeader title="More" />
      <ul className={`card ${styles.list}`}>
        {moreItems.map((item) => (
          <li key={item.href}>
            <Link href={item.href}>
              <span className={styles.icon}>
                <Icon icon={item.icon} />
              </span>
              {item.label}
              <Icon icon={ArrowRight} size={18} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
