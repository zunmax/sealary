import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Check } from "@phosphor-icons/react/ssr";
import { Icon } from "./Icon";

type ActionButtonProps = Omit<React.ComponentProps<"button">, "children"> & {
  /** What the button's action is doing now; `null` while it is not running. */
  step: string | null;
  /** Whether the action has just succeeded, and what the button says for that moment. */
  isDone?: boolean;
  doneText?: string;
  icon?: PhosphorIcon;
  children: string;
};

/** A button that names each step of its action beside a spinner, then shows a check mark for a moment when it succeeds. */
export function ActionButton({
  step,
  isDone = false,
  doneText = "Done",
  icon,
  children,
  disabled,
  type = "button",
  ...rest
}: ActionButtonProps) {
  const isShowingDone = isDone && step === null;
  const text = step ?? (isShowingDone ? doneText : children);
  return (
    <button
      type={type}
      disabled={disabled || step !== null}
      aria-busy={step !== null}
      data-done={isShowingDone || undefined}
      {...rest}
    >
      {isShowingDone ? <Icon icon={Check} size={16} /> : icon && <Icon icon={icon} size={16} />}
      <span aria-live="polite">
        <span key={text} className="swap">
          {text}
        </span>
      </span>
    </button>
  );
}
