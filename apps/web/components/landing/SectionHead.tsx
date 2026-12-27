import styles from "./LandingPage.module.css";

type SectionHeadProps = { id: string; text: string; children: React.ReactNode };

/** A section heading and a short paragraph beside it; on wide screens each line of the heading stays whole. */
export function SectionHead({ id, text, children }: SectionHeadProps) {
  return (
    <header className={styles.head}>
      <h2 id={id} data-reveal="rise">
        {children}
      </h2>
      <p data-reveal="fade">{text}</p>
    </header>
  );
}
