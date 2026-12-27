"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./DotRipples.module.css";

/** Pixels from one dot to the next. */
const PITCH = 13;
/** Dot radii in pixels: at the centre of the disc, at its edge and beyond, and at the crest of a ring. */
const CENTRE_RADIUS = 3.6;
const EDGE_RADIUS = 0.7;
const MAX_RADIUS = 5.6;
/** Seconds a single ring lasts, and how many pixels it travels in one. */
const RING_LIFE = 1.1;
const RING_SPEED = 300;
/** Pixels from the centre at which the endless rings have faded out. */
const RINGS_REACH = 260;

/** Pixels a ring adds to the radius of a dot `far` pixels from the centre, `seconds` after the rings started. */
type Swell = (far: number, seconds: number) => number;

const noRing: Swell = () => 0;

const singleRing: Swell = (far, seconds) => {
  const fromCrest = Math.abs(far - seconds * RING_SPEED);
  return Math.max(0, 1 - fromCrest / 40) * 2.6 * Math.max(0, 1 - seconds / RING_LIFE);
};

const endlessRings: Swell = (far, seconds) =>
  Math.max(0, Math.sin(far / 22 - seconds * 4.8)) * 2.4 * Math.max(0, 1 - far / RINGS_REACH);

type DotRipplesProps = {
  /** How far down the panel the centre is, from 0 to 1. */
  centre: number;
  /** One ring runs outward each time this changes. */
  source: string | undefined;
  /** Whether rings run outward without end. */
  isActive: boolean;
};

/** A halftone disc in the text colour that fills its positioned parent, with rings running through its dots. It holds still
for reduced motion. */
export function DotRipples({ centre, source, isActive }: DotRipplesProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const lastSource = useRef(source);
  const isStill = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const hasNewSource = lastSource.current !== source;
    lastSource.current = source;
    const swell = isStill ? noRing : isActive ? endlessRings : hasNewSource ? singleRing : noRing;
    let width = 0;
    let height = 0;
    let frame = 0;
    let start: number | null = null;
    let seconds = 0;

    const draw = () => {
      const x0 = width / 2;
      const y0 = height * centre;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = getComputedStyle(canvas).color;
      for (let y = y0 % PITCH; y < height; y += PITCH) {
        for (let x = x0 % PITCH; x < width; x += PITCH) {
          const far = Math.hypot(x - x0, y - y0);
          const ring = swell(far, seconds);
          const radius = Math.max(EDGE_RADIUS, CENTRE_RADIUS - far / 46) + ring;
          ctx.globalAlpha = Math.min(1, 0.16 + Math.max(0, 0.5 - far / 340) + ring * 0.16);
          ctx.beginPath();
          ctx.arc(x, y, Math.min(MAX_RADIUS, radius), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const tick = (now: number) => {
      start ??= now;
      seconds = (now - start) / 1000;
      draw();
      if (isActive || seconds < RING_LIFE) frame = requestAnimationFrame(tick);
    };

    const resize = new ResizeObserver(([entry]) => {
      if (!entry) return;
      ({ width, height } = entry.contentRect);
      const ratio = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    });
    resize.observe(canvas);
    if (swell !== noRing) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [centre, source, isActive, isStill]);

  return <canvas ref={ref} className={styles.canvas} aria-hidden="true" />;
}
