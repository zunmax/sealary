"use client";

import { useEffect, useRef } from "react";
import { SEAL_PATH } from "@/components/shell/SealMark";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./DotMorph.module.css";

/** Draws one shape in black on a 48 by 48 box. */
type ShapeDraw = (ctx: CanvasRenderingContext2D) => void;

/** Sealary's mark in the same coordinates as Wordmark's SVG: the disc with the seal cut out of it, its eye filled back in. */
const sealMark: ShapeDraw = (ctx) => {
  ctx.beginPath();
  ctx.arc(24, 24, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fill(new Path2D(SEAL_PATH));
  ctx.globalCompositeOperation = "source-over";
  ctx.beginPath();
  ctx.arc(29.6, 22.2, 1.6, 0, Math.PI * 2);
  ctx.fill();
};

/** A padlock with a keyhole. */
const padlock: ShapeDraw = (ctx) => {
  ctx.lineWidth = 5;
  ctx.stroke(new Path2D("M15 22V15a9 9 0 0 1 18 0v7"));
  ctx.beginPath();
  ctx.roundRect(8, 21, 32, 23, 5);
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(24, 30.5, 3.4, 0, Math.PI * 2);
  ctx.rect(22.4, 31, 3.2, 7);
  ctx.fill();
};

/** A shield with a check mark cut through it. */
const shield: ShapeDraw = (ctx) => {
  ctx.fill(new Path2D("M24 3 41 9.5V22c0 11-7.4 18.6-17 22.5C14.4 40.6 7 33 7 22V9.5Z"));
  ctx.globalCompositeOperation = "destination-out";
  ctx.lineWidth = 4.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D("M15.5 23.5 21.5 29.5 32.5 17"));
};

const SHAPES = [sealMark, padlock, shield];

/** Seconds each shape holds, then takes to turn into the next one; the change runs outward from the centre. */
const HOLD = 2.6;
const MORPH = 1.7;
/** Share of the morph the outermost dots wait before they start to change. */
const SPREAD = 0.4;
/** Frames per second; the dots move slowly, so 30 is smooth enough and halves the work. */
const FRAME = 1 / 30;
/** Upper bound on the number of dots, which sets the grid pitch on large panels. */
const MAX_DOTS = 3000;
/** The shape's box as a share of the panel's shorter side. */
const SHAPE_SIZE = 0.74;
/** Coverage is sampled this many times per dot in each direction. */
const SUPERSAMPLE = 3;

/** One number for each dot, row by row. */
type Field = Float32Array;
type Grid = { pitch: number; cols: number; rows: number; width: number; height: number };

const at = (values: ArrayLike<number>, i: number) => values[i] ?? 0;

function gridFor(width: number, height: number): Grid {
  const pitch = Math.max(8, Math.ceil(Math.sqrt((width * height) / MAX_DOTS)));
  return { pitch, cols: Math.ceil(width / pitch), rows: Math.ceil(height / pitch), width, height };
}

/** Each dot's share of its cell that the shape covers, from 0 to 1. */
function coverage(grid: Grid, draw: ShapeDraw): Field {
  const canvas = document.createElement("canvas");
  canvas.width = grid.cols * SUPERSAMPLE;
  canvas.height = grid.rows * SUPERSAMPLE;
  const field = new Float32Array(grid.cols * grid.rows);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return field;
  const size = SHAPE_SIZE * Math.min(grid.width, grid.height);
  const scale = SUPERSAMPLE / grid.pitch;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.translate((grid.width - size) / 2, (grid.height - size) / 2);
  ctx.scale(size / 48, size / 48);
  draw(ctx);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      let sum = 0;
      for (let dy = 0; dy < SUPERSAMPLE; dy++) {
        for (let dx = 0; dx < SUPERSAMPLE; dx++) {
          const pixel = (row * SUPERSAMPLE + dy) * canvas.width + col * SUPERSAMPLE + dx;
          /** Four bytes a pixel, the last of them its opacity. */
          sum += at(pixels, pixel * 4 + 3);
        }
      }
      field[row * grid.cols + col] = sum / (255 * SUPERSAMPLE * SUPERSAMPLE);
    }
  }
  return field;
}

/** Distance in cells from each cell to the nearest cell where `target` holds, by a two-pass chamfer transform. */
function distanceTo(grid: Grid, target: (i: number) => boolean): Field {
  const { cols, rows } = grid;
  const far = cols + rows;
  const d = new Float32Array(cols * rows).map((_, i) => (target(i) ? 0 : far));
  const pass = (i: number, j: number, cost: number) => {
    d[i] = Math.min(at(d, i), at(d, j) + cost);
  };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (x > 0) pass(i, i - 1, 1);
      if (y > 0) pass(i, i - cols, 1);
      if (x > 0 && y > 0) pass(i, i - cols - 1, Math.SQRT2);
      if (x < cols - 1 && y > 0) pass(i, i - cols + 1, Math.SQRT2);
    }
  }
  for (let y = rows - 1; y >= 0; y--) {
    for (let x = cols - 1; x >= 0; x--) {
      const i = y * cols + x;
      if (x < cols - 1) pass(i, i + 1, 1);
      if (y < rows - 1) pass(i, i + cols, 1);
      if (x < cols - 1 && y < rows - 1) pass(i, i + cols + 1, Math.SQRT2);
      if (x > 0 && y < rows - 1) pass(i, i + cols - 1, Math.SQRT2);
    }
  }
  return d;
}

/** Signed distance in cells to the shape's edge, negative inside. Cells on the edge use their coverage instead, so the
outline stays smooth; blending two of these fields morphs one shape into the other. */
function signedField(grid: Grid, draw: ShapeDraw): Field {
  const cover = coverage(grid, draw);
  const toInside = distanceTo(grid, (i) => at(cover, i) >= 0.5);
  const toOutside = distanceTo(grid, (i) => at(cover, i) < 0.5);
  return cover.map((c, i) => {
    const signed = c >= 0.5 ? 0.5 - at(toOutside, i) : at(toInside, i) - 0.5;
    return Math.abs(signed) <= 0.5 ? 0.5 - c : signed;
  });
}

const smooth = (t: number) => {
  const x = Math.min(Math.max(t, 0), 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
};

/** A halftone panel: dots in the text colour (set `color` in CSS) form Sealary's mark, a padlock and a shield in turn, each
turning into the next from the centre outward. It plays only while on screen and holds the mark still for reduced
motion. */
export function DotMorph({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const isStill = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let grid: Grid | null = null;
    let fields: Field[] = [];
    let reach: Field = new Float32Array(0);
    let isVisible = true;
    let frame = 0;
    let last = -Infinity;
    let start: number | null = null;
    /** Seconds into the animation at the last frame drawn; times come only from frame timestamps, never mixed clocks. */
    let elapsed = 0;

    const build = (width: number, height: number) => {
      const ratio = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const next = gridFor(width, height);
      grid = next;
      fields = SHAPES.map((draw) => signedField(next, draw));
      const half = (SHAPE_SIZE * Math.min(width, height)) / 2;
      reach = new Float32Array(next.cols * next.rows).map((_, i) => {
        const x = ((i % next.cols) + 0.5) * next.pitch - width / 2;
        const y = (Math.floor(i / next.cols) + 0.5) * next.pitch - height / 2;
        return Math.min(Math.hypot(x, y) / half, 1);
      });
    };

    const draw = (seconds: number) => {
      const cycle = HOLD + MORPH;
      const step = Math.floor(seconds / cycle);
      const from = fields[step % fields.length];
      const to = fields[(step + 1) % fields.length];
      if (!grid || !from || !to) return;
      const progress = (seconds - step * cycle - HOLD) / MORPH;
      const faint = new Path2D();
      const tiers = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
      const maxRadius = grid.pitch * 0.46;
      for (let i = 0; i < from.length; i++) {
        const x = ((i % grid.cols) + 0.5) * grid.pitch;
        const y = (Math.floor(i / grid.cols) + 0.5) * grid.pitch;
        const mix = smooth((progress - SPREAD * at(reach, i)) / (1 - SPREAD));
        const signed = at(from, i) + (at(to, i) - at(from, i)) * mix;
        const level = Math.min(Math.max(0.5 - signed / 0.9, 0), 1);
        if (level < 0.06) {
          faint.moveTo(x + 0.8, y);
          faint.arc(x, y, 0.8, 0, Math.PI * 2);
          continue;
        }
        /** A slow ripple runs outward through the dots, so the held shape still breathes. */
        const radius = Math.max(
          maxRadius * Math.sqrt(level) * (0.93 + 0.07 * Math.sin(seconds * 1.6 - at(reach, i) * 6)),
          0.8,
        );
        const tier = tiers[Math.min(3, Math.floor(level * 4))];
        tier?.moveTo(x + radius, y);
        tier?.arc(x, y, radius, 0, Math.PI * 2);
      }
      ctx.clearRect(0, 0, grid.width, grid.height);
      ctx.fillStyle = getComputedStyle(canvas).color;
      ctx.globalAlpha = 0.16;
      ctx.fill(faint);
      tiers.forEach((path, index) => {
        ctx.globalAlpha = 0.45 + (0.55 * (index + 1)) / 4;
        ctx.fill(path);
      });
      ctx.globalAlpha = 1;
      canvas.dataset.ready = "";
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (!isVisible || now - last < FRAME * 1000) return;
      last = now;
      start ??= now;
      elapsed = (now - start) / 1000;
      draw(elapsed);
    };

    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width === 0 || height === 0) return;
      build(width, height);
      draw(elapsed);
    });
    const onScreen = new IntersectionObserver(([entry]) => {
      isVisible = Boolean(entry?.isIntersecting);
    });
    resize.observe(canvas);
    onScreen.observe(canvas);
    if (!isStill) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      onScreen.disconnect();
    };
  }, [isStill]);

  return <canvas ref={ref} className={`${styles.canvas} ${className}`} aria-hidden="true" />;
}
