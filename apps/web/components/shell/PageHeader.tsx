import { sectionGroup, type Section } from "@/lib/nav";
import { SectionArt } from "./SectionArt";
import styles from "./PageHeader.module.css";

/** With a `section`, the header is a banner with that section's art; without one, a plain title line. */
export function PageHeader({
  title,
  lede,
  section,
  children,
}: {
  title: string;
  lede?: string;
  section?: Section;
  children?: React.ReactNode;
}) {
  if (!section) {
    return (
      <header className={styles.header}>
        <div className={styles.text}>
          <h1>{title}</h1>
          {lede && <p>{lede}</p>}
        </div>
        {children && <div className={styles.actions}>{children}</div>}
      </header>
    );
  }
  return (
    <header className={styles.banner}>
      <div className={styles.panel}>
        <div className={styles.copy}>
          <span className={styles.kicker}>{sectionGroup(section)}</span>
          <h1>{title}</h1>
          {lede && <p>{lede}</p>}
          {children && <div className={styles.bannerActions}>{children}</div>}
        </div>
        <SectionArt section={section} className={styles.art} />
      </div>
    </header>
  );
}
