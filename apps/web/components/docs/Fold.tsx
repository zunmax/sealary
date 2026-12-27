import { CaretRight } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import styles from "./Guide.module.css";

/** A line that opens to show more; several of them in a row share one box. */
export function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className={styles.fold}>
      <summary>
        <Icon icon={CaretRight} size={14} />
        {title}
      </summary>
      <div className={styles.foldText}>{children}</div>
    </details>
  );
}
