import { DocsHeader } from "@/components/docs/DocsHeader";
import { DocsMenu } from "@/components/docs/DocsMenu";
import styles from "./docs.module.css";

/** The docs sit outside the app's sections, so reading them needs no wallet. */
export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return (
    <div className={styles.docs}>
      <DocsHeader />
      <div className={styles.columns}>
        <DocsMenu />
        <main className={styles.main}>{children}</main>
      </div>
    </div>
  );
}
