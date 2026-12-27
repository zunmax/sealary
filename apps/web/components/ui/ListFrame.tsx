"use client";

import { Children, useState } from "react";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Icon } from "./Icon";
import styles from "./ListFrame.module.css";

/** One column heading; `span` covers several of the rows' columns, and `isEnd` lines it up with right-aligned figures. */
type Heading = { label: string; span?: number; isEnd?: boolean };

type ListFrameProps = {
  /** Rows that show before the list scrolls; end on a half row so the cut row hints at more. */
  rows: number;
  /** Height of one row, in px. */
  rowHeight?: number;
  count: number;
  isLoading?: boolean;
  emptyIcon: PhosphorIcon;
  emptyText: string;
  label: string;
  /** Headings over the rows, which must be subgrids of the list. `className` hides `li[data-head]` where rows wrap. */
  headings?: Heading[];
  /** Takes the height of the card beside it, and never less than `rows`. */
  isStretched?: boolean;
  isOrdered?: boolean;
  className?: string;
  children?: React.ReactNode;
};

/** Rows drawn at a time, so an account with thousands of entries still opens at once. */
const BATCH = 100;

/** A list box: three rows tall while loading, empty or short, growing to `rows`, then scrolling inside. */
export function ListFrame({
  rows,
  rowHeight = 56,
  count,
  isLoading = false,
  emptyIcon,
  emptyText,
  label,
  headings,
  isStretched = false,
  isOrdered = false,
  className = "",
  children,
}: ListFrameProps) {
  const [limit, setLimit] = useState(BATCH);
  const style = {
    "--frame-h": `${rows * rowHeight}px`,
    "--row-h": `${rowHeight}px`,
  } as React.CSSProperties;

  if (count === 0 && isLoading) {
    return (
      <div
        className={styles.frame}
        style={style}
        data-fill={isStretched || undefined}
        role="status"
        aria-label={`Loading ${label.toLowerCase()}`}
      >
        {Array.from({ length: 3 }, (_, i) => (
          <span key={i} className={styles.skeleton} style={{ animationDelay: `${i * 90}ms` }}>
            <i />
            <i />
            <i />
            <i />
          </span>
        ))}
      </div>
    );
  }
  if (count === 0) {
    return (
      <div
        className={`${styles.frame} ${styles.empty}`}
        style={style}
        data-fill={isStretched || undefined}
      >
        <Icon icon={emptyIcon} size={28} />
        <span>{emptyText}</span>
      </div>
    );
  }
  const items = Children.toArray(children);
  const List = isOrdered ? "ol" : "ul";
  return (
    <List
      className={`scroll ${styles.frame} ${styles.list} ${className}`}
      style={style}
      data-fill={isStretched || undefined}
      data-head={headings ? "" : undefined}
      tabIndex={0}
      aria-label={label}
    >
      {headings && (
        <li className={styles.head} data-head="" aria-hidden="true">
          {headings.map((heading) => (
            <span
              key={heading.label}
              data-end={heading.isEnd || undefined}
              style={heading.span ? { gridColumn: `span ${heading.span}` } : undefined}
            >
              {heading.label}
            </span>
          ))}
        </li>
      )}
      {items.slice(0, limit)}
      {items.length > limit && (
        <li className={styles.more}>
          <button type="button" className="btn btn-sm" onClick={() => setLimit(limit + BATCH)}>
            Show {Math.min(BATCH, items.length - limit)} more
          </button>
        </li>
      )}
    </List>
  );
}
