"use client";

import { useCopy } from "@/lib/use-copy";
import { Icon } from "./Icon";

/** Copies `text` and shows for a moment whether it worked: an icon button, or a full button with `children` as its label. */
export function CopyButton({
  text,
  label,
  className,
  children,
}: {
  text: string;
  label: string;
  className?: string;
  children?: string;
}) {
  const { icon, text: result, isCopied, copy } = useCopy();
  return (
    <button
      type="button"
      className={className ?? "btn btn-quiet btn-icon btn-sm"}
      aria-label={children ? undefined : (result ?? label)}
      title={result ?? label}
      data-done={isCopied || undefined}
      onClick={() => void copy(text)}
    >
      <Icon icon={icon} size={16} />
      {children && (
        <span key={result} className="swap">
          {result ?? children}
        </span>
      )}
    </button>
  );
}
