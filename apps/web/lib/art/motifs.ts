import type { Section } from "@/lib/nav";

/** A signed distance in motif space, where the motif fills [-1, 1]² with y pointing down: negative inside. */
type Shape = (x: number, y: number) => number;
/** A shape and the ink it paints, from 0 (none) to 1 (strongest). */
type Layer = [shape: Shape, ink: number];

/** Width of the soft edge, in motif units. */
const EDGE = 0.035;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const circle =
  (cx: number, cy: number, r: number): Shape =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) - r;
const ring =
  (cx: number, cy: number, r: number, w: number): Shape =>
  (x, y) =>
    Math.abs(Math.hypot(x - cx, y - cy) - r) - w;
const box =
  (cx: number, cy: number, hx: number, hy: number, r = 0): Shape =>
  (x, y) => {
    const qx = Math.abs(x - cx) - hx + r,
      qy = Math.abs(y - cy) - hy + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
const segment =
  (ax: number, ay: number, bx: number, by: number, r: number): Shape =>
  (x, y) => {
    const px = x - ax,
      py = y - ay,
      dx = bx - ax,
      dy = by - ay;
    const t = clamp((px * dx + py * dy) / (dx * dx + dy * dy));
    return Math.hypot(px - dx * t, py - dy * t) - r;
  };
const polyline = (points: [number, number][], r: number): Shape => {
  const parts = points.slice(1).map(([bx, by], i) => {
    const [ax, ay] = points[i] ?? [bx, by];
    return segment(ax, ay, bx, by, r);
  });
  return (x, y) => Math.min(...parts.map((part) => part(x, y)));
};
const rotated = (shape: Shape, cx: number, cy: number, angle: number): Shape => {
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  return (x, y) =>
    shape(cx + (x - cx) * cos + (y - cy) * sin, cy - (x - cx) * sin + (y - cy) * cos);
};
const diamond =
  (cx: number, cy: number, a: number, b: number): Shape =>
  (x, y) =>
    (Math.abs(x - cx) / a + Math.abs(y - cy) / b - 1) * Math.min(a, b) * 0.8;
const sparkle = (cx: number, cy: number, s: number): Shape => {
  const tall = diamond(cx, cy, 0.17 * s, s),
    wide = diamond(cx, cy, s, 0.17 * s),
    core = circle(cx, cy, 0.2 * s);
  return (x, y) => Math.min(tall(x, y), wide(x, y), core(x, y));
};
const person = (cx: number, cy: number, s: number): Shape[] => [
  circle(cx, cy - 0.32 * s, 0.2 * s),
  box(cx, cy + 0.26 * s, 0.36 * s, 0.3 * s, 0.26 * s),
];

/** Paints the layers in order, so a later layer covers an earlier one; cut-outs such as the check mark rely on this. */
function paint(layers: Layer[]): Shape {
  return (x, y) => {
    let ink = 0;
    for (const [shape, value] of layers) {
      const cover = clamp(0.5 - shape(x, y) / EDGE);
      if (cover > 0) ink = ink * (1 - cover) + value * cover;
    }
    return ink;
  };
}

const BARS: [centre: number, height: number][] = [
  [-0.72, 0.5],
  [-0.24, 0.82],
  [0.24, 0.66],
  [0.72, 1.12],
];
const TREND: [number, number][] = [
  [-0.9, 0.05],
  [-0.48, -0.28],
  [0, -0.08],
  [0.48, -0.42],
  [0.9, -0.78],
];
const CALENDAR_DAYS = Array.from({ length: 12 }, (_, k) => ({
  x: -0.6 + (k % 4) * 0.4,
  y: -0.06 + Math.floor(k / 4) * 0.3,
  paid: k < 7,
}));

const MOTIFS: Record<Section, Shape> = {
  dashboard: paint([
    [segment(-0.98, 0.9, 0.98, 0.9, 0.015), 0.6],
    ...BARS.map(([cx, h], i): Layer => [box(cx, 0.88 - h / 2, 0.17, h / 2, 0.05), 0.42 + i * 0.13]),
    [polyline(TREND, 0.035), 1],
    ...TREND.map(([x, y]): Layer => [circle(x, y, 0.085), 1]),
    ...TREND.map(([x, y]): Layer => [circle(x, y, 0.035), 0.15]),
  ]),
  payroll: paint([
    [box(0, 0.14, 0.84, 0.72, 0.1), 0.55],
    [box(0, -0.42, 0.84, 0.16, 0.08), 0.92],
    [segment(-0.45, -0.8, -0.45, -0.5, 0.055), 1],
    [segment(0.45, -0.8, 0.45, -0.5, 0.055), 1],
    ...CALENDAR_DAYS.map((day): Layer => [
      box(day.x, day.y, 0.14, 0.1, 0.03),
      day.paid ? 0.95 : 0.3,
    ]),
    ...CALENDAR_DAYS.filter((day) => day.paid).map((day): Layer => [
      polyline(
        [
          [day.x - 0.07, day.y],
          [day.x - 0.02, day.y + 0.05],
          [day.x + 0.07, day.y - 0.05],
        ],
        0.018,
      ),
      0.3,
    ]),
  ]),
  employees: paint([
    ...person(-0.56, 0.05, 0.78).map((shape): Layer => [shape, 0.45]),
    ...person(0.56, 0.05, 0.78).map((shape): Layer => [shape, 0.45]),
    ...person(0, 0.22, 1.06).map((shape): Layer => [(x, y) => shape(x, y) - 0.06, 0.06]),
    ...person(0, 0.22, 1.06).map((shape): Layer => [shape, 0.92]),
  ]),
  agents: paint([
    [ring(0, 0, 0.72, 0.012), 0.35],
    ...[0, 1.7, 3.6, 5.1].map((a): Layer => [
      circle(0.72 * Math.cos(a), 0.72 * Math.sin(a), 0.045),
      0.6,
    ]),
    [sparkle(0, 0, 0.82), 0.96],
    [sparkle(0.64, -0.62, 0.26), 0.72],
    [sparkle(-0.7, 0.56, 0.22), 0.58],
  ]),
  accounting: paint([
    [box(0, 0.12, 0.96, 0.64, 0.06), 0.28],
    [rotated(box(-0.46, 0, 0.42, 0.6, 0.04), -0.46, 0, 0.12), 0.82],
    [rotated(box(0.46, 0, 0.42, 0.6, 0.04), 0.46, 0, -0.12), 0.66],
    ...Array.from({ length: 6 }, (_, i): Layer => [
      rotated(segment(-0.74, -0.38 + i * 0.15, -0.18, -0.38 + i * 0.15, 0.014), -0.46, 0, 0.12),
      0.32,
    ]),
    ...Array.from({ length: 6 }, (_, i): Layer => [
      rotated(segment(0.18, -0.38 + i * 0.15, 0.74, -0.38 + i * 0.15, 0.014), 0.46, 0, -0.12),
      0.28,
    ]),
    [segment(0, -0.6, 0, 0.66, 0.022), 0.15],
  ]),
  verification: paint([
    [segment(-0.26, 0.36, -0.46, 0.96, 0.13), 0.55],
    [segment(0.26, 0.36, 0.46, 0.96, 0.13), 0.55],
    [(x, y) => Math.hypot(x, y) - (0.66 + 0.05 * Math.cos(14 * Math.atan2(y, x))), 0.9],
    [ring(0, 0, 0.5, 0.022), 0.45],
    [
      polyline(
        [
          [-0.26, 0],
          [-0.07, 0.19],
          [0.28, -0.2],
        ],
        0.065,
      ),
      0.18,
    ],
  ]),
};

const hash = (i: number, j: number) => {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth value noise in 0..1, the same on every run. */
const noise = (x: number, y: number) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j),
    b = hash(i + 1, j),
    c = hash(i, j + 1),
    d = hash(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
};

/** The section's ink density (0..1) at a point of the art, in the art's own units. The motif fills a square of `size`
centred at (x, y); `texture` sets how much soft noise shows around it. */
export function motifField(
  section: Section,
  { size, x, y, texture }: { size: number; x: number; y: number; texture: number },
) {
  const motif = MOTIFS[section],
    half = size / 2;
  return (px: number, py: number) =>
    Math.max(
      motif((px - x) / half, (py - y) / half),
      texture * noise((px / size) * 5, (py / size) * 5),
    );
}
