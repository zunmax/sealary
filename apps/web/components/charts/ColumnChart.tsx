"use client";

import { ChartBar } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { formatAmount } from "@/lib/format";
import { useScrub } from "./use-scrub";
import styles from "./charts.module.css";

type Column = { label: string; value: number };

/** The most recent columns shown; older ones would make each column too thin to read. */
const SHOWN = 12;

/** One series of columns on full-height tracks. The latest column is highlighted with its value above it; hovering or
arrowing across the chart moves the highlight. */
export function ColumnChart({
  data,
  unit,
  seriesLabel,
  emptyText,
}: {
  data: Column[];
  unit: string;
  seriesLabel: string;
  emptyText: string;
}) {
  const columns = data.slice(-SHOWN);
  const { index, handlers } = useScrub(columns.length);

  /** Fewer columns can arrive while the pointer rests on one that is then gone. */
  const active = Math.min(index ?? Infinity, columns.length - 1);
  const picked = columns[active];

  if (!picked) {
    return (
      <div className={`${styles.columnWrap} ${styles.blank}`}>
        <Icon icon={ChartBar} size={28} />
        <span>{emptyText}</span>
      </div>
    );
  }

  const max = Math.max(...columns.map((column) => column.value)) || 1;

  return (
    <div className={styles.columnWrap}>
      <div
        className={styles.columns}
        tabIndex={0}
        aria-label={`${seriesLabel} by month. Use the arrow keys to read each month.`}
        {...handlers}
      >
        <span
          className={`num ${styles.bubble}`}
          /** Kept half its own widest size from each side, so the first and last columns do not push it out. Of the
          chart's height, 40px of top padding and 28px of month label are not part of the bars. */
          style={{
            left: `clamp(72px, ${((active + 0.5) / columns.length) * 100}%, 100% - 72px)`,
            bottom: `calc(${picked.value / max} * (100% - 68px) + 36px)`,
          }}
          aria-live="polite"
        >
          {formatAmount(picked.value)} <small>{unit}</small>
        </span>
        {columns.map((column, i) => (
          <div key={column.label} className={styles.column} data-active={i === active || undefined}>
            <span className={styles.track}>
              <span
                className={styles.bar}
                style={{ height: `${(column.value / max) * 100}%`, animationDelay: `${i * 45}ms` }}
              />
            </span>
            <span className={styles.columnLabel}>{column.label}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>
          {seriesLabel} by month, in {unit}
        </caption>
        <tbody>
          {columns.map((column) => (
            <tr key={column.label}>
              <th scope="row">{column.label}</th>
              <td>{formatAmount(column.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
