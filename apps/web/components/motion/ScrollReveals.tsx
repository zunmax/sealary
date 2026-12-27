"use client";

import { useEffect } from "react";

/** An element reveals once its top passes this share of the viewport height. */
const START = 0.88;

/** Hides every [data-reveal] element that starts below the fold, then reveals each one the first time it scrolls in (see
globals.css for the styles). Each cell of a "cells" grid reveals on its own, so stacked cells on a phone appear one by
one, and cells in the same row start a beat apart, left to right. */
export function ScrollReveals() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const limit = START * innerHeight;
    const below = (el: Element) => el.getBoundingClientRect().top > limit;
    const targets: HTMLElement[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("[data-reveal]")) {
      if (el.dataset.reveal !== "cells") {
        if (below(el)) targets.push(el);
        continue;
      }
      const columns = getComputedStyle(el).gridTemplateColumns.split(" ").length;
      [...el.children].forEach((cell, i) => {
        (cell as HTMLElement).style.setProperty("--col", String(i % columns));
        if (below(cell)) targets.push(cell as HTMLElement);
      });
    }

    const reveal = (el: HTMLElement) => {
      el.dataset.revealed = "yes";
      observer.unobserve(el);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) reveal(entry.target as HTMLElement);
      },
      { rootMargin: `0px 0px -${Math.round((1 - START) * 100)}% 0px` },
    );
    /** Near the end of the page an element may never rise past the line, so reaching the bottom reveals the rest. */
    const atEnd = () => {
      if (innerHeight + scrollY < document.documentElement.scrollHeight - 2) return;
      for (const el of targets)
        if (el.dataset.revealed === "no" && el.getBoundingClientRect().top < innerHeight)
          reveal(el);
    };
    for (const el of targets) {
      el.dataset.revealed = "no";
      if (el.dataset.reveal === "stagger")
        [...el.children].forEach((child, i) =>
          (child as HTMLElement).style.setProperty("--i", String(i)),
        );
      observer.observe(el);
    }
    addEventListener("scroll", atEnd, { passive: true });
    atEnd();
    return () => {
      observer.disconnect();
      removeEventListener("scroll", atEnd);
    };
  }, []);
  return null;
}
