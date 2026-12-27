import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Icon } from "./Icon";
import styles from "./StatTile.module.css";

type StatTileProps = {
  label: string;
  icon: PhosphorIcon;
  /** The colour of the badge and the sparkline. */
  tone: "accent" | "blue" | "green" | "ink";
  /** "…" while it is being read. */
  value: string;
  unit?: string;
  note?: React.ReactNode;
  /** Oldest first; drawn as a sparkline with the latest point marked. */
  trend?: number[];
};

const W = 120;
const H = 36;

function sparkPath(values: number[]) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const y = (value: number) => H - 4 - ((value - min) / span) * (H - 8);
  return {
    d: values
      .map((value, index) => {
        const x = (index / (values.length - 1)) * W;
        return `${index ? "L" : "M"}${x.toFixed(1)} ${y(value).toFixed(1)}`;
      })
      .join(" "),
    lastY: y(values.at(-1) ?? min),
  };
}

/** A figure on a raised inner card, under a strip with a coloured icon and its label. */
export function StatTile({ label, icon, tone, value, unit, note, trend }: StatTileProps) {
  const spark = trend && trend.length > 1 ? sparkPath(trend) : null;
  return (
    <div className={styles.tile} data-tone={tone}>
      <div className={styles.head}>
        <span className={styles.badge}>
          <Icon icon={icon} size={16} />
        </span>
        <span className={styles.label}>{label}</span>
      </div>
      <div className={styles.body}>
        <div
          className={`num ${styles.value}`}
          style={{ "--length": value.length } as React.CSSProperties}
        >
          <span key={value} className={value === "…" ? styles.waiting : `swap ${styles.figure}`}>
            {value}
          </span>
          {unit && <span className={styles.unit}>{unit}</span>}
        </div>
        <div className={styles.foot}>
          {note && <div className={styles.note}>{note}</div>}
          {spark && (
            <svg className={styles.spark} viewBox={`-4 -4 ${W + 8} ${H + 8}`} aria-hidden="true">
              <path d={`${spark.d} V${H} H0 Z`} className={styles.fill} />
              <path d={spark.d} pathLength={1} className={styles.line} />
              <circle cx={W} cy={spark.lastY} r={4} className={styles.dot} />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
