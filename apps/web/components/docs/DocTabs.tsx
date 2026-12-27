"use client";

import { useId, useRef, useState } from "react";
import styles from "./DocTabs.module.css";

/** The same step for different tools, one shown at a time. `panels` has one entry for each of `labels`. */
export function DocTabs({
  name,
  labels,
  panels,
}: {
  name: string;
  labels: string[];
  panels: React.ReactNode[];
}) {
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = (shown + step + labels.length) % labels.length;
    setShown(next);
    row.current?.querySelectorAll("button")[next]?.focus();
  };

  return (
    <div className={styles.tabs}>
      <div ref={row} role="tablist" aria-label={name} className={styles.row} onKeyDown={onKeyDown}>
        {labels.map((label, index) => (
          <button
            key={label}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel-${index}`}
            aria-selected={index === shown}
            tabIndex={index === shown ? 0 : -1}
            onClick={() => setShown(index)}
          >
            {label}
          </button>
        ))}
      </div>
      {/** Every panel stays in the page, so the browser's search and Copy page find them all. */}
      {panels.map((panel, index) => (
        <div
          key={labels[index]}
          role="tabpanel"
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          hidden={index !== shown}
          className={styles.panel}
        >
          <b className="sr-only">{labels[index]}</b>
          {panel}
        </div>
      ))}
    </div>
  );
}
