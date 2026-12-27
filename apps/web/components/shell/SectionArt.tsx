import { lowPoly } from "@/lib/art/low-poly";
import { motifField } from "@/lib/art/motifs";
import type { Section } from "@/lib/nav";
import styles from "./SectionArt.module.css";

const WIDTH = 520;
const HEIGHT = 300;
const SHADES = [
  styles.shade0,
  styles.shade1,
  styles.shade2,
  styles.shade3,
  styles.shade4,
  styles.shade5,
  styles.shade6,
];

/** The section's motif as low-poly triangles that fade in column by column. Cropped to fill its box at any size. */
export function SectionArt({ section, className }: { section: Section; className?: string }) {
  const field = motifField(section, {
    size: HEIGHT * 0.78,
    x: WIDTH * 0.58,
    y: HEIGHT / 2,
    texture: 0.3,
  });
  const columns = lowPoly(field, {
    width: WIDTH,
    height: HEIGHT,
    columns: 22,
    rows: 12,
    shades: SHADES.length,
  });
  return (
    <div className={className} aria-hidden="true">
      <svg
        className={styles.art}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="xMidYMid slice"
      >
        {columns.map((triangles, i) => (
          <g key={i} className={styles.column} style={{ "--column": i } as React.CSSProperties}>
            {triangles.map((triangle, k) => (
              <polygon key={k} points={triangle.points} className={SHADES[triangle.shade]} />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
