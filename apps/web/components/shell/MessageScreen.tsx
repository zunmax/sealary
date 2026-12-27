import { ThemeToggle } from "./ThemeToggle";
import { Wordmark } from "./Wordmark";
import styles from "./MessageScreen.module.css";

/** A whole screen with one message, for an address or a page that cannot be shown; `children` is the way on from it. */
export function MessageScreen({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.screen}>
      <header className={styles.bar}>
        <Wordmark />
        <ThemeToggle />
      </header>
      <main className={styles.main}>
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </main>
    </div>
  );
}
