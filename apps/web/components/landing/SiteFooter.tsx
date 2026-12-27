import type { Route } from "next";
import Link from "next/link";
import { ArrowUpRight } from "@phosphor-icons/react/ssr";
import { Wordmark } from "@/components/shell/Wordmark";
import { Icon } from "@/components/ui/Icon";
import { SealOutline } from "./SealOutline";
import styles from "./SiteFooter.module.css";

const COLUMNS: { title: string; links: { href: Route; label: string }[] }[] = [
  {
    title: "Sections",
    links: [
      { href: "#how", label: "How it works" },
      { href: "#runs", label: "How it runs" },
      { href: "#roles", label: "Roles" },
      { href: "#privacy", label: "Privacy" },
      { href: "#faq", label: "FAQ" },
    ],
  },
  {
    title: "App",
    links: [
      { href: "/employer", label: "For companies" },
      { href: "/employee", label: "For employees" },
      { href: "/accountant", label: "For accountants" },
      { href: "/verify", label: "Verify a payment" },
      { href: "/docs", label: "Docs" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy policy" },
      { href: "/terms", label: "Terms of use" },
    ],
  },
];

/** One dark panel with two corners cut out: the app button sits in the top one, the wordmark in the bottom one. */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.panel}>
        <div className={styles.columns}>
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title} className={styles.column}>
              <h2>{column.title}</h2>
              {column.links.map((link) => (
                <Link key={link.href} href={link.href}>
                  <span>{link.label}</span>
                </Link>
              ))}
            </nav>
          ))}
          <SealOutline className={styles.seal} />
        </div>

        {/** Each line rises in on its own when the footer scrolls into view (data-reveal="stagger"). */}
        <p className={styles.headline} data-reveal="stagger">
          <span>Pay in public. </span>
          <span>
            Keep the <b>amounts</b> private.
          </span>
        </p>

        <div className={`${styles.notch} ${styles.top}`}>
          <Link href="/employer" className={styles.launch}>
            <span>Launch app</span>
            <span>
              <Icon icon={ArrowUpRight} size={18} />
            </span>
          </Link>
        </div>
        <div className={`${styles.notch} ${styles.bottom}`}>
          <Wordmark />
          <span className={styles.network}>
            <span className={styles.dot} aria-hidden="true" />
            Runs on Stellar testnet
          </span>
        </div>
      </div>
    </footer>
  );
}
