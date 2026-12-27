"use client";

import { Icon } from "@/components/ui/Icon";
import { pageMarkdown } from "@/lib/docs/markdown";
import { useCopy } from "@/lib/use-copy";

/** Copies the page it stands on as Markdown, for example to ask an AI tool about it. */
export function CopyPage() {
  const { icon, text, isCopied, copy } = useCopy();

  const copyArticle = (button: HTMLElement) => {
    const article = button.closest("article");
    if (article) void copy(pageMarkdown(article));
  };

  return (
    <button
      type="button"
      className="btn btn-sm"
      data-done={isCopied || undefined}
      onClick={(event) => copyArticle(event.currentTarget)}
    >
      <Icon icon={icon} size={16} />
      <span key={text} className="swap">
        {text ?? "Copy page"}
      </span>
    </button>
  );
}
