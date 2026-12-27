import { Screenshot } from "./Screenshot";
import styles from "./Guide.module.css";

/** A screenshot in a frame. */
export function Shot(props: React.ComponentProps<typeof Screenshot>) {
  return (
    <div className={styles.shot}>
      <Screenshot {...props} />
    </div>
  );
}
