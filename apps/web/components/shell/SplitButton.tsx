"use client";

import type { Route } from "next";
import Link from "next/link";
import { useId, useRef } from "react";
import { CaretDown } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { useAnchoredPopover } from "@/lib/use-anchored-popover";
import styles from "./SplitButton.module.css";

type SplitButtonProps = {
  label: string;
  href: Route;
  menuLabel: string;
  items: { label: string; href: Route }[];
};

/** A main action with a menu of related actions, joined in one shape. The menu is a popover in the top layer, so no
container on the page can cover or clip it; the browser closes it on Escape or a click outside. */
export function SplitButton({ label, href, menuLabel, items }: SplitButtonProps) {
  const caretRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const menuId = useId();
  const open = useAnchoredPopover(caretRef, menuRef, "end");

  return (
    <div className={styles.split}>
      <Link href={href} className={styles.main}>
        {label}
      </Link>
      <button
        ref={caretRef}
        type="button"
        className={styles.more}
        aria-label={menuLabel}
        aria-expanded={open}
        popoverTarget={menuId}
      >
        <Icon icon={CaretDown} size={18} />
      </button>
      <ul ref={menuRef} id={menuId} className={`menu ${styles.menu}`} popover="auto">
        {items.map((item) => (
          <li key={item.label}>
            <Link href={item.href} onClick={() => menuRef.current?.hidePopover()}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
