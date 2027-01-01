import { Warning } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";

/** What an employee gives away with gas of their own, because Stellar names the sender of every XLM payment. */
export function GasWarning() {
  return (
    <div className="warn-note" role="note">
      <Icon icon={Warning} size={18} />
      <span>
        Everyone can see which address sends XLM to your gas. Do not send it from your connected
        wallet, because that would show that this account is yours.
      </span>
    </div>
  );
}
