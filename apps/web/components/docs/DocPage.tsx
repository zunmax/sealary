import Link from "next/link";
import { ArrowLeft, ArrowRight } from "@phosphor-icons/react/ssr";
import { JsonLd } from "@/components/shell/JsonLd";
import { Icon } from "@/components/ui/Icon";
import {
  DOC_HREFS,
  docEntry,
  docPlace,
  firstPage,
  type DocHref,
  type DocSections,
} from "@/lib/docs/pages";
import { absoluteUrl } from "@/lib/site";
import { CopyPage } from "./CopyPage";
import { OnThisPage } from "./OnThisPage";
import styles from "./DocPage.module.css";

type DocPageProps<Href extends DocHref> = {
  href: Href;
  /** Text above the first heading. */
  intro?: React.ReactNode;
  /** The text under each heading that lib/docs/pages.ts lists for this page. */
  sections: DocSections<Href>;
};

/** One page of the docs, with its outline beside it and links to the pages before and after it. */
export function DocPage<Href extends DocHref>({ href, intro, sections }: DocPageProps<Href>) {
  const entry = docEntry(href);
  const texts: Record<string, React.ReactNode> = sections;
  const index = DOC_HREFS.indexOf(href);
  const before = DOC_HREFS[index - 1];
  const after = DOC_HREFS[index + 1];
  const { tab, group } = docPlace(href);
  const trail = [
    { name: "Docs", path: "/docs" },
    { name: tab.label, path: firstPage(tab) },
    { name: entry.title, path: href },
  ];
  return (
    <div className={styles.layout}>
      <JsonLd
        data={{
          "@type": "BreadcrumbList",
          itemListElement: trail.map(({ name, path }, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name,
            item: absoluteUrl(path),
          })),
        }}
      />
      <article className={styles.page}>
        <header className={styles.head}>
          <span className={styles.group} data-frame>
            {group}
          </span>
          <div className={styles.title}>
            <h1>{entry.title}</h1>
            <CopyPage />
          </div>
          <p>{entry.lede}</p>
        </header>
        {intro && <div className={styles.section}>{intro}</div>}
        {Object.entries(entry.sections).map(([id, title]) => (
          <section key={id} className={styles.section} aria-labelledby={id}>
            <h2 id={id}>{title}</h2>
            {texts[id]}
          </section>
        ))}
        <nav className={styles.ends} aria-label="Previous and next page" data-frame>
          {before && (
            <Link href={before}>
              <Icon icon={ArrowLeft} size={16} />
              <span>{docEntry(before).label}</span>
            </Link>
          )}
          {after && (
            <Link href={after} className={styles.after}>
              <span>{docEntry(after).label}</span>
              <Icon icon={ArrowRight} size={16} />
            </Link>
          )}
        </nav>
      </article>
      <OnThisPage key={href} sections={entry.sections} />
    </div>
  );
}
