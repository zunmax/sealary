"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CaretDown, Check } from "@phosphor-icons/react/ssr";
import { useAnchoredPopover } from "@/lib/use-anchored-popover";
import { FieldLabel } from "./FieldLabel";
import { Icon } from "./Icon";
import styles from "./Select.module.css";

type SelectProps = {
  label: string;
  options: { value: string; label: string }[];
  /** The value of the chosen option. */
  value: string;
  disabled?: boolean;
  /** Shown while there is nothing to choose. */
  placeholder?: string;
  onChange: (value: string) => void;
};

/** How long after a key the next one still extends the typed search. */
const TYPING_MS = 600;

/** A labelled field that picks one of a few options, with a menu in the app's theme. The focus stays on the field, and the
arrow keys, Home, End, Enter, Space, Escape and typing a name work as in the browser's own select. */
export function Select({
  label,
  options,
  value,
  disabled = false,
  placeholder,
  onChange,
}: SelectProps) {
  const fieldRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();
  const listId = `${id}-list`;
  const chosen = options.findIndex((option) => option.value === value);
  /** The option the keyboard or the pointer is on. */
  const [active, setActive] = useState(0);
  const open = useAnchoredPopover(fieldRef, listRef, "fill", () => setActive(Math.max(chosen, 0)));

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const choose = (index: number) => {
    listRef.current?.hidePopover();
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
  };

  /** The next option that starts with what was typed; the same letter again moves on to the one after. */
  const search = (key: string, now: number) => {
    const { text, at } = typed.current;
    const next = now - at < TYPING_MS && text !== key ? text + key : key;
    typed.current = { text: next, at: now };
    const from = next.length === 1 ? active + 1 : active;
    const order = [...options.keys()].map((i) => (from + i) % options.length);
    return order.find((i) => options[i]?.label.toLowerCase().startsWith(next)) ?? active;
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const { key } = event;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!open) {
      if (key !== "ArrowDown" && key !== "ArrowUp") return;
      event.preventDefault();
      return listRef.current?.showPopover();
    }
    if (key === "Tab") return listRef.current?.hidePopover();
    const isTyping = typed.current.text !== "" && event.timeStamp - typed.current.at < TYPING_MS;
    if (key === "Enter" || (key === " " && !isTyping)) {
      event.preventDefault();
      return choose(active);
    }
    const last = options.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    };
    const next =
      moves[key] ?? (key.length === 1 ? search(key.toLowerCase(), event.timeStamp) : null);
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  return (
    <div className="field">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <button
        ref={fieldRef}
        id={id}
        type="button"
        className={`input ${styles.field}`}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={disabled || options.length === 0}
        popoverTarget={listId}
        onKeyDown={onKeyDown}
      >
        <span>{options[chosen]?.label ?? placeholder}</span>
        <Icon icon={CaretDown} size={16} />
      </button>
      <ul
        ref={listRef}
        id={listId}
        className={`menu scroll ${styles.list}`}
        popover="auto"
        role="listbox"
        aria-label={label}
      >
        {options.map((option, index) => (
          <li
            key={option.value}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === chosen}
            data-active={index === active}
            onPointerMove={() => setActive(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(index)}
          >
            <span>{option.label}</span>
            {index === chosen && <Icon icon={Check} size={16} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
