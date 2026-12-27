import styles from "./PublicShell.module.css";
import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";

type PublicShellProps = {
  /** "text" narrows the column to a readable line length. */
  width: "app" | "text";
  children: React.ReactNode;
};

/** The frame of a page outside the app's sections, so it needs no wallet: a bar, and one column below it. */
export function PublicShell({ width, children }: PublicShellProps) {
  return (
    <div className={styles.shell} data-width={width}>
      <header className={styles.bar}>
        <Wordmark />
        <span className={styles.network}>Testnet</span>
        <ThemeToggle />
      </header>
      <main className={`page stagger ${styles.main}`}>{children}</main>
    </div>
  );
}
