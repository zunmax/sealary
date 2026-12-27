import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

/** Positions and sizes are in diagram units: `x`, `y` are the node's centre inside a `width` by `height` canvas. */
export type FlowNode = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  icon: PhosphorIcon;
  isHub?: boolean;
};

/** `at` is when, in seconds into each cycle, a light leaves `from`; it reaches `to` {@link BEAM} seconds later. */
export type FlowEdge = { from: string; to: string; at: number; isStriped?: boolean };

/** Seconds a light takes along one wire; FlowDiagram.module.css times the beam keyframes to match. */
export const BEAM = 0.9;

/** Width of the top-to-bottom canvas, the gap between nodes in one row, and the space between rows for the wires. */
export const DOWN_WIDTH = 320;
const DOWN_GAP = 10;
const DOWN_ROW_GAP = 52;
const DOWN_EDGE = 14;

/** A left-to-right wire: straight when level, otherwise an elbow with rounded corners halfway along. */
export function wireAcross(x1: number, y1: number, x2: number, y2: number) {
  if (Math.abs(y1 - y2) < 0.5) return `M${x1} ${y1}H${x2}`;
  const xm = (x1 + x2) / 2;
  const r = Math.min(8, Math.abs(y2 - y1) / 2, Math.abs(x2 - xm));
  const s = y2 > y1 ? 1 : -1;
  return `M${x1} ${y1}H${xm - r}Q${xm} ${y1} ${xm} ${y1 + s * r}V${y2 - s * r}Q${xm} ${y2} ${xm + r} ${y2}H${x2}`;
}

/** The same wire turned on its side, for the top-to-bottom layout. */
export function wireDown(x1: number, y1: number, x2: number, y2: number) {
  if (Math.abs(x1 - x2) < 0.5) return `M${x1} ${y1}V${y2}`;
  const ym = (y1 + y2) / 2;
  const r = Math.min(8, Math.abs(x2 - x1) / 2, Math.abs(y2 - ym));
  const s = x2 > x1 ? 1 : -1;
  return `M${x1} ${y1}V${ym - r}Q${x1} ${ym} ${x1 + s * r} ${ym}H${x2 - s * r}Q${x2} ${ym} ${x2} ${ym + r}V${y2}`;
}

/** Turns a left-to-right diagram into a top-to-bottom one for narrow screens: each column of nodes (nodes that share an x)
becomes a row, spread evenly across the narrower canvas. */
export function layoutDown(nodes: FlowNode[]): { nodes: FlowNode[]; height: number } {
  const columns = [...new Set(nodes.map((n) => n.x))].sort((a, b) => a - b);
  const placed: FlowNode[] = [];
  let y = DOWN_EDGE;
  for (const x of columns) {
    const row = nodes.filter((n) => n.x === x).sort((a, b) => a.y - b.y);
    const rowHeight = Math.max(...row.map((n) => n.h));
    const w = Math.min(
      ...row.map((n) => n.w),
      (DOWN_WIDTH - 2 * DOWN_EDGE - (row.length - 1) * DOWN_GAP) / row.length,
    );
    const span = row.length * w + (row.length - 1) * DOWN_GAP;
    row.forEach((n, i) => {
      const nodeWidth = n.isHub ? n.w : w;
      placed.push({
        ...n,
        w: nodeWidth,
        x: (DOWN_WIDTH - span) / 2 + i * (w + DOWN_GAP) + w / 2,
        y: y + rowHeight / 2,
      });
    });
    y += rowHeight + DOWN_ROW_GAP;
  }
  return { nodes: placed, height: y - DOWN_ROW_GAP + DOWN_EDGE };
}
