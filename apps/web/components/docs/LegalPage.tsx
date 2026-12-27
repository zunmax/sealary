import { PublicShell } from "@/components/shell/PublicShell";
import { formatDay } from "@/lib/calendar";
import styles from "./DocPage.module.css";

type LegalPageProps = {
  title: string;
  lede: string;
  /** The day the text last changed, as YYYY-MM-DD. */
  updated: string;
  /** The text of each section by its heading, in the order they appear. */
  sections: Record<string, React.ReactNode>;
};

/** The privacy policy or the terms, set like a page of the docs. */
export function LegalPage({ title, lede, updated, sections }: LegalPageProps) {
  return (
    <PublicShell width="text">
      <article className={styles.page}>
        <header className={styles.head}>
          <span className={styles.group}>
            Last updated <time dateTime={updated}>{formatDay(updated)}</time>
          </span>
          <div className={styles.title}>
            <h1>{title}</h1>
          </div>
          <p>{lede}</p>
        </header>
        {Object.entries(sections).map(([heading, text]) => (
          <section key={heading} className={styles.section}>
            <h2>{heading}</h2>
            {text}
          </section>
        ))}
      </article>
    </PublicShell>
  );
}
