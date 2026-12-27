"use client";

import { useAction } from "@/lib/stellar/use-action";
import { ActionButton } from "./ActionButton";

type RetryButtonProps = { className: string; onRetry: () => Promise<unknown> };

/** A button that runs a failed read again; its progress shows on the button itself. */
export function RetryButton({ className, onRetry }: RetryButtonProps) {
  const action = useAction();
  const retry = () =>
    action.run(async (progress) => {
      progress("Trying again");
      await onRetry();
    });
  return (
    <ActionButton className={className} step={action.step} onClick={retry}>
      Try again
    </ActionButton>
  );
}
