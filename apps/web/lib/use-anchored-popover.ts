"use client";

import { useEffect, useEffectEvent, useState } from "react";

/** Gap between the button and its menu, and the least space the menu keeps from the window's edges. */
const GAP = 6;
const EDGE = 8;

/** Places a `popover="auto"` element at the button that opens it and returns whether it is open. `end` aligns their right
edges; `fill` gives the menu the button's width, or its own `min-width` from the same left edge when that is wider.
`onOpen` runs just before it shows. */
export function useAnchoredPopover(
  anchorRef: React.RefObject<HTMLElement | null>,
  menuRef: React.RefObject<HTMLElement | null>,
  align: "end" | "fill",
  onOpen?: () => void,
): boolean {
  const [open, setOpen] = useState(false);
  const opening = useEffectEvent(() => onOpen?.());

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    /** Placed under the button before it shows. Once open it is measured, so that it stays inside the window's sides, and
    one that would pass the bottom is flipped above the button. */
    const onBeforeToggle = (event: Event) => {
      if ((event as ToggleEvent).newState !== "open") return;
      opening();
      const anchor = anchorRef.current?.getBoundingClientRect();
      if (!anchor) return;
      menu.style.top = `${anchor.bottom + GAP}px`;
      if (align === "fill") {
        menu.style.left = `${anchor.left}px`;
        menu.style.width = `${anchor.width}px`;
      }
    };
    const onToggle = (event: Event) => {
      const isOpen = (event as ToggleEvent).newState === "open";
      setOpen(isOpen);
      const anchor = anchorRef.current?.getBoundingClientRect();
      if (!isOpen || !anchor) return;
      const left =
        align === "end"
          ? anchor.right - menu.offsetWidth
          : Math.min(anchor.left, document.documentElement.clientWidth - EDGE - menu.offsetWidth);
      menu.style.left = `${Math.max(left, EDGE)}px`;
      if (anchor.bottom + GAP + menu.offsetHeight > window.innerHeight - EDGE)
        menu.style.top = `${Math.max(anchor.top - GAP - menu.offsetHeight, EDGE)}px`;
    };
    menu.addEventListener("beforetoggle", onBeforeToggle);
    menu.addEventListener("toggle", onToggle);
    return () => {
      menu.removeEventListener("beforetoggle", onBeforeToggle);
      menu.removeEventListener("toggle", onToggle);
    };
  }, [align, anchorRef, menuRef]);

  /** The menu is placed for where the button was; moving the page would leave it behind, so it closes instead. */
  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const close = () => menu?.hidePopover();
    const onScroll = (event: Event) => {
      if (event.target !== menu) close();
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", close);
    };
  }, [menuRef, open]);

  return open;
}
