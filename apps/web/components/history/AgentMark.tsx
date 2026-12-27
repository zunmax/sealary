import { Robot } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import styles from "./HistoryList.module.css";

const LABEL = "Paid by an AI agent";

/** Marks a payment that an AI agent made. */
export function AgentMark() {
  return (
    <span className={styles.agent} role="img" aria-label={LABEL} title={LABEL}>
      <Icon icon={Robot} size={16} />
    </span>
  );
}
