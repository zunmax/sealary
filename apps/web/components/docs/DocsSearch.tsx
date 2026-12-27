"use client";

import { useDeferredValue, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Hash, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { DOC_HREFS, docEntry, docPlace, type DocHref } from "@/lib/docs/pages";
import styles from "./DocsSearch.module.css";

/** A page or one of its sections. `text` is what the typed words are looked for in. */
type Entry = {
  href: DocHref | `${DocHref}#${string}`;
  title: string;
  place: string;
  icon: PhosphorIcon;
  text: string;
};

const ENTRIES: Entry[] = DOC_HREFS.flatMap((href) => {
  const { title, label, lede, icon, sections } = docEntry(href);
  const { tab } = docPlace(href);
  const page = {
    href,
    title,
    place: tab.label,
    icon,
    text: `${title} ${label} ${lede} ${tab.label}`.toLowerCase(),
  };
  return [
    page,
    ...Object.entries(sections).map(([id, heading]) => ({
      href: `${href}#${id}` as const,
      title: heading,
      place: `${tab.label}, ${title}`,
      icon: Hash,
      /** The id often has the app's own word for what the heading says, such as "revoke". */
      text: `${heading} ${id} ${title} ${tab.label}`.toLowerCase(),
    })),
  ];
});

const MAX_RESULTS = 20;

/** Entries that contain every word of `query`, those with the first word in their title on top. */
function find(query: string): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const [firstWord] = words;
  if (!firstWord) return ENTRIES.filter((entry) => !entry.href.includes("#")).slice(0, MAX_RESULTS);
  const inTitle = (entry: Entry) => (entry.title.toLowerCase().includes(firstWord) ? 0 : 1);
  return ENTRIES.filter((entry) => words.every((word) => entry.text.includes(word)))
    .sort((a, b) => inTitle(a) - inTitle(b))
    .slice(0, MAX_RESULTS);
}

/** The search field in the docs header. It or Ctrl K opens a pop-up, in which the arrow keys and Enter work. */
export function DocsSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(0);
  const results = find(useDeferredValue(query));

  const open = () => {
    if (dialog.current?.open) return;
    setQuery("");
    setChosen(0);
    dialog.current?.showModal();
    input.current?.focus();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      open();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const go = (href: Entry["href"]) => {
    dialog.current?.close();
    router.push(href);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && results.length > 0) {
      event.preventDefault();
      const next = (chosen + step + results.length) % results.length;
      setChosen(next);
      document.getElementById(`docs-result-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && results[chosen]) go(results[chosen].href);
  };

  return (
    <>
      <button
        type="button"
        className={styles.field}
        aria-label="Search the docs"
        aria-keyshortcuts="Control+K"
        onClick={open}
      >
        <Icon icon={MagnifyingGlass} size={18} />
        <span>Search the docs</span>
        <kbd>Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Search the docs"
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      >
        <div className={styles.panel}>
          <label className={styles.input}>
            <Icon icon={MagnifyingGlass} size={18} />
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-label="Search the docs"
              aria-expanded="true"
              aria-controls="docs-results"
              aria-activedescendant={results[chosen] && `docs-result-${chosen}`}
              placeholder="Search the docs"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setChosen(0);
              }}
              onKeyDown={onKeyDown}
            />
          </label>
          <ul
            id="docs-results"
            role="listbox"
            aria-label="Results"
            className={`scroll ${styles.results}`}
          >
            {results.map((entry, index) => (
              <li
                key={entry.href}
                id={`docs-result-${index}`}
                role="option"
                aria-selected={index === chosen}
                onMouseMove={() => setChosen(index)}
                onClick={() => go(entry.href)}
              >
                <Icon icon={entry.icon} size={18} />
                <span>
                  <b>{entry.title}</b>
                  <span>{entry.place}</span>
                </span>
              </li>
            ))}
            {results.length === 0 && (
              <li className="empty" role="presentation">
                <Icon icon={MagnifyingGlass} size={28} />
                <span>Nothing found</span>
              </li>
            )}
          </ul>
        </div>
      </dialog>
    </>
  );
}
