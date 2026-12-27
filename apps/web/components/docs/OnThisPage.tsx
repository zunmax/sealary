"use client";

import { useEffect, useState } from "react";
import { ListBullets } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import styles from "./OnThisPage.module.css";

/** A heading counts as reached once it is this close, in pixels, to the top of the window, just below the header. */
const REACHED = 160;

/** The sections of a page beside its text, with the one being read marked. */
export function OnThisPage({ sections }: { sections: Record<string, string> }) {
  const ids = Object.keys(sections);
  const [reading, setReading] = useState(ids[0]);

  useEffect(() => {
    const headings = [...document.querySelectorAll<HTMLElement>("article h2[id]")];
    const update = () => {
      /** The last sections can be too short to reach the top, so the end of the page counts as reading the last one. */
      const isAtEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      const reached = headings.filter((heading) => heading.getBoundingClientRect().top <= REACHED);
      setReading((isAtEnd && scrollY > 0 ? headings : reached).at(-1)?.id ?? headings[0]?.id);
    };
    update();
    addEventListener("scroll", update, { passive: true });
    return () => removeEventListener("scroll", update);
  }, []);

  return (
    <nav className={styles.outline} aria-labelledby="on-this-page" data-frame>
      <p id="on-this-page">
        <Icon icon={ListBullets} size={16} />
        On this page
      </p>
      {ids.map((id) => (
        <a key={id} href={`#${id}`} aria-current={id === reading ? "true" : undefined}>
          {sections[id]}
        </a>
      ))}
    </nav>
  );
}
