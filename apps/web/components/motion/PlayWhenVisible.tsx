"use client";

import { useEffect, useRef } from "react";

type PlayWhenVisibleProps = React.HTMLAttributes<HTMLDivElement>;

/** A div whose data-playing is "yes" only while it is on screen, so CSS can pause its looping animations with
`[data-playing="no"] { animation-play-state: paused }`. */
export function PlayWhenVisible(props: PlayWhenVisibleProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      el.dataset.playing = entry?.isIntersecting ? "yes" : "no";
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return <div ref={ref} data-playing="no" {...props} />;
}
