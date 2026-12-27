import { EyeSlash } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { hidingText } from "@/lib/hiding-text";
import type { Salaries } from "@/lib/stellar/use-salaries";

/** Tells someone with a waiting salary how well it hides among those of everyone. */
export function HidingNote({ waiting, unclaimed }: Pick<Salaries, "waiting" | "unclaimed">) {
  if (waiting.length === 0 || unclaimed === null) return null;
  return (
    <div className="warn-note" role="note">
      <Icon icon={EyeSlash} size={18} />
      <span>{hidingText(waiting.length, unclaimed)}</span>
    </div>
  );
}
