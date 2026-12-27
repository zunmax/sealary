"use client";

import { useState } from "react";

/** The column under the pointer, or moved to with the arrow keys once the chart has focus; `null` when none is picked. The
columns share the chart's width equally. */
export function useScrub(count: number) {
  const [index, setIndex] = useState<number | null>(null);
  const clamp = (i: number) => Math.max(0, Math.min(count - 1, i));

  return {
    index,
    handlers: {
      onPointerMove(event: React.PointerEvent<HTMLElement>) {
        const box = event.currentTarget.getBoundingClientRect();
        const share = (event.clientX - box.left) / box.width;
        setIndex(clamp(Math.floor(share * count)));
      },
      onPointerLeave: () => setIndex(null),
      onBlur: () => setIndex(null),
      onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        setIndex((i) => clamp(i === null ? count - 1 : i + step));
      },
    },
  };
}
