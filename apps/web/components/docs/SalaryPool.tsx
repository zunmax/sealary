"use client";

import { useState } from "react";
import { Pause, Play } from "@phosphor-icons/react/ssr";
import { PlayWhenVisible } from "@/components/motion/PlayWhenVisible";
import { Icon } from "@/components/ui/Icon";
import { Tabs } from "@/components/ui/Tabs";
import { STAGES, VIEWS, type View } from "./pool-story";
import { PoolCanvas } from "./PoolCanvas";
import styles from "./SalaryPool.module.css";

const LABEL =
  "Company A pays A1, A2 and A3, and Company B pays B1, B2 and B3. All six salaries go into one shared pool. A2 sends a proof to the relayer, which passes it to the pool, and one salary leaves the pool for A2.";

/** Six salaries go into the pool and one comes out, in four stages that follow each other while the picture is on screen.
Every stage shows either what happens or what a stranger can see of it. */
export function SalaryPool() {
  const [view, setView] = useState<View>(VIEWS[0]);
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const stage = STAGES[index] ?? STAGES[0];

  return (
    <PlayWhenVisible className={styles.figure} data-frame>
      <div className={styles.bar}>
        <Tabs label="What the picture shows" options={VIEWS} value={view} onChange={setView} />
        <button
          type="button"
          className={`btn btn-sm btn-icon ${styles.play}`}
          aria-label={isPlaying ? "Pause" : "Play"}
          onClick={() => setIsPlaying(!isPlaying)}
        >
          <Icon icon={isPlaying ? Pause : Play} size={16} />
        </button>
      </div>

      <div role="img" aria-label={LABEL} className={styles.picture}>
        <PoolCanvas direction="across" stage={stage.id} view={view} />
        <PoolCanvas direction="down" stage={stage.id} view={view} />
      </div>

      <div className={styles.stages} role="group" aria-label="Stages">
        {STAGES.map(({ id, label }, i) => (
          <button
            key={id}
            type="button"
            aria-pressed={i === index}
            onClick={() => {
              setIndex(i);
              setIsPlaying(false);
            }}
          >
            <span className={styles.track}>
              {i === index && (
                <span
                  className={isPlaying ? styles.time : styles.full}
                  onAnimationEnd={() => setIndex((index + 1) % STAGES.length)}
                />
              )}
            </span>
            {i + 1}. {label}
          </button>
        ))}
      </div>

      {/** All captions share one place, so that the page below does not move when a longer one follows. */}
      <div className={styles.captions} aria-live={isPlaying ? "off" : "polite"}>
        {STAGES.flatMap(({ id, captions }) =>
          VIEWS.map((option) => (
            <p
              key={`${id} ${option}`}
              data-shown={(id === stage.id && option === view) || undefined}
            >
              {captions[option]}
            </p>
          )),
        )}
      </div>
    </PlayWhenVisible>
  );
}
