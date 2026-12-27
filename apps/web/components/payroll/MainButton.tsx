import { ActionButton } from "@/components/ui/ActionButton";
import styles from "./RunCard.module.css";

/** The one filled button of a RunCard. */
export function MainButton(props: Omit<React.ComponentProps<typeof ActionButton>, "className">) {
  return <ActionButton className={`btn ${styles.main}`} {...props} />;
}
