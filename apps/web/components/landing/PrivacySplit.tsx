"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, Globe, LockSimple, LockSimpleOpen } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./PrivacySplit.module.css";

const PUBLIC = [
  "That a payment happened",
  "Which payroll contract paid",
  "How many salaries it paid",
  "How much USDC you convert",
];
const PRIVATE = ["Each salary", "Your cUSDC balance", "The names on your team", "Who was paid"];

/** Characters the sealed text flickers through, like ciphertext. */
const GLYPHS = "0123456789abcdef";
/** One loop for a row, in milliseconds: sealed, opening left to right, open, closing right to left. */
const SEALED = 1600;
const OPENING = 900;
const OPEN = 2600;
const CLOSING = 600;
const LOOP = SEALED + OPENING + OPEN + CLOSING;
/** Each row starts its loop this much after the one above it. */
const ROW_OFFSET = 380;
const FRAME = 50;

/** How much of a row is readable at `time` ms into its loop, from 0 (sealed) to 1 (open). */
function openness(time: number) {
  const t = ((time % LOOP) + LOOP) % LOOP;
  if (t < SEALED) return 0;
  if (t < SEALED + OPENING) return (t - SEALED) / OPENING;
  if (t < SEALED + OPENING + OPEN) return 1;
  return 1 - (t - SEALED - OPENING - OPEN) / CLOSING;
}

/** The text with every character past the open share swapped for a glyph; spaces stay, so words keep their shape. Glyphs
come from a hash of the frame and position, not Math.random, so the server and the browser render the same text. */
function seal(text: string, open: number, frame: number) {
  const readable = Math.round(open * text.length);
  return [...text]
    .map((char, i) => {
      if (i < readable || char === " ") return char;
      const hash = Math.imul(frame * 31 + i, 2654435761) >>> 0;
      return GLYPHS[(hash >>> 7) % GLYPHS.length];
    })
    .join("");
}

/** Two panels: what anyone reading Stellar sees, and what only the payroll's keys open. The private lines loop between
sealed ciphertext and plain text while the panels are on screen. */
export function PrivacySplit() {
  const ref = useRef<HTMLDivElement>(null);
  const isStill = useReducedMotion();
  const [isVisible, setIsVisible] = useState(false);
  const [time, setTime] = useState(0);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) =>
      setIsVisible(Boolean(entry?.isIntersecting)),
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible || isStill) return;
    const id = setInterval(() => setTime((t) => t + FRAME), FRAME);
    return () => clearInterval(id);
  }, [isVisible, isStill]);

  return (
    <div ref={ref} className={styles.split}>
      <section className={`${styles.panel} ${styles.public}`} aria-labelledby="privacy-public">
        <header className={styles.top}>
          <span className={styles.badge}>
            <Icon icon={Globe} size={16} />
          </span>
          <div>
            <h3 id="privacy-public">Public on Stellar</h3>
            <p>Everyone can see</p>
          </div>
        </header>
        <ul className={styles.rows}>
          {PUBLIC.map((line) => (
            <li key={line}>
              <Icon icon={Eye} size={16} />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${styles.panel} ${styles.sealed}`} aria-labelledby="privacy-private">
        <header className={styles.top}>
          <span className={styles.badge}>
            <Icon icon={LockSimple} size={16} />
          </span>
          <div>
            <h3 id="privacy-private">Private to your payroll</h3>
            <p>Only you and those you choose can see</p>
          </div>
        </header>
        <ul className={styles.rows}>
          {PRIVATE.map((line, i) => {
            const open = isStill ? 1 : openness(time - i * ROW_OFFSET);
            return (
              <li
                key={line}
                data-open={open === 1 || undefined}
                style={{ "--open": open } as React.CSSProperties}
              >
                <Icon icon={open === 1 ? LockSimpleOpen : LockSimple} size={16} />
                <span className="sr-only">{line}</span>
                <span aria-hidden="true">
                  {open === 1 ? line : seal(line, open, time / FRAME + i * 7)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
