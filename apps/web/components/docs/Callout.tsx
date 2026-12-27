import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Info, Lightbulb, Warning } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import styles from "./Guide.module.css";

const TONES: Record<"note" | "tip" | "warning", PhosphorIcon> = {
  note: Info,
  tip: Lightbulb,
  warning: Warning,
};

type CalloutProps = { tone?: keyof typeof TONES; children: React.ReactNode };

/** A box that stands out from the text: a note, a tip, or a warning about what can cost money or time. */
export function Callout({ tone = "note", children }: CalloutProps) {
  return (
    <div className={styles.callout} data-tone={tone}>
      <Icon icon={TONES[tone]} size={18} />
      <p>{children}</p>
    </div>
  );
}
