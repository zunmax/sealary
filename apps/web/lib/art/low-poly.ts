type Point = [x: number, y: number];
type Corners = [Point, Point, Point];
type Triangle = { points: string; shade: number };

/** A fixed-seed generator, so the same art comes out on every render. */
function seeded(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** Splits a width × height box into a jittered grid of triangles and shades each one 0..shades-1 by the field at its
centre. Returns the triangles grouped by grid column, left to right. */
export function lowPoly(
  field: (x: number, y: number) => number,
  {
    width,
    height,
    columns,
    rows,
    shades,
  }: { width: number; height: number; columns: number; rows: number; shades: number },
): Triangle[][] {
  const random = seeded(7),
    cw = width / columns,
    ch = height / rows;
  /** Edge points stay on the border so the triangles always cover the whole box. */
  const points = Array.from({ length: (rows + 1) * (columns + 1) }, (_, n): Point => {
    const i = n % (columns + 1),
      j = Math.floor(n / (columns + 1));
    return [
      i * cw + (i % columns ? (random() - 0.5) * cw * 0.7 : 0),
      j * ch + (j % rows ? (random() - 0.5) * ch * 0.7 : 0),
    ];
  });
  const pointAt = (i: number, j: number): Point => points[j * (columns + 1) + i] ?? [0, 0];
  return Array.from({ length: columns }, (_, i) =>
    Array.from({ length: rows }, (_, j): Corners[] => {
      const a = pointAt(i, j),
        b = pointAt(i + 1, j),
        c = pointAt(i + 1, j + 1),
        d = pointAt(i, j + 1);
      return (i + j) % 2
        ? [
            [a, b, c],
            [a, c, d],
          ]
        : [
            [a, b, d],
            [b, c, d],
          ];
    })
      .flat()
      .map((corners) => {
        const value = field(
          (corners[0][0] + corners[1][0] + corners[2][0]) / 3,
          (corners[0][1] + corners[1][1] + corners[2][1]) / 3,
        );
        return {
          points: corners.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" "),
          shade: Math.min(shades - 1, Math.floor(value * shades)),
        };
      }),
  );
}
