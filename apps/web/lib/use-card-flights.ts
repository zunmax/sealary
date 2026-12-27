"use client";

import { useLayoutEffect, useRef } from "react";

type Place = { column: HTMLElement; left: number; top: number; shownTop: number };

const FLIGHT = { duration: 750, easing: "cubic-bezier(.32, .72, 0, 1)" };
const STAGGER_MS = 90;

/** Where each `data-card` element inside `board` sits, from the board's top-left corner. Offsets ignore a running entry
animation; `shownTop` keeps a card that is scrolled out of its list at the list's edge. Hidden lists are left out. */
function placesIn(board: HTMLElement): Map<string, Place> {
  const origin = board.getBoundingClientRect();
  const places = new Map<string, Place>();
  for (const card of board.querySelectorAll<HTMLElement>("[data-card]")) {
    const id = card.dataset.card;
    const list = card.parentElement;
    const column = card.closest<HTMLElement>("[data-column]");
    if (!id || !list || !column) continue;
    const box = list.getBoundingClientRect();
    if (box.width === 0) continue;
    const listTop = box.top - origin.top;
    const top = listTop + card.offsetTop - list.offsetTop - list.scrollTop;
    places.set(id, {
      column,
      left: box.left - origin.left + card.offsetLeft - list.offsetLeft,
      top,
      shownTop: Math.max(listTop, Math.min(top, listTop + box.height - card.offsetHeight)),
    });
  }
  return places;
}

/** The lists clip their cards, so a copy placed over the board makes the trip while the real card waits hidden. */
function fly(board: HTMLElement, card: HTMLElement, from: Place, to: Place, delay: number) {
  const copy = card.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-card");
  copy.setAttribute("data-flying", "");
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, {
    left: `${to.left}px`,
    top: `${to.shownTop}px`,
    width: `${card.offsetWidth}px`,
    height: `${card.offsetHeight}px`,
  });
  board.append(copy);
  const dx = from.left - to.left;
  const dy = from.shownTop - to.shownTop;
  card.animate({ visibility: ["hidden", "hidden"] }, { duration: FLIGHT.duration + delay });
  const flight = copy.animate(
    {
      transform: [
        `translate(${dx}px, ${dy}px)`,
        `translate(${dx / 2}px, ${dy / 2 - 22}px) rotate(3deg)`,
        "none",
      ],
    },
    { ...FLIGHT, delay, fill: "backwards" },
  );
  const land = () => copy.remove();
  flight.finished.then(land, land);
}

/** Moves the cards of a board when `moment` changes: a card that changed column flies there and the others slide into
place. Call `capture` right before the state change, while the cards are still where they were. */
export function useCardFlights(moment: unknown) {
  const board = useRef<HTMLDivElement>(null);
  const before = useRef<Map<string, Place> | null>(null);

  const capture = () => {
    before.current = board.current && placesIn(board.current);
  };

  useLayoutEffect(() => {
    const root = board.current;
    const start = before.current;
    before.current = null;
    if (!root || !start || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let flights = 0;
    for (const [id, to] of placesIn(root)) {
      const from = start.get(id);
      const card = root.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
      if (!from || !card) continue;
      if (from.column !== to.column) fly(root, card, from, to, (flights++ % 3) * STAGGER_MS);
      else if (from.top !== to.top)
        card.animate({ translate: [`0 ${from.top - to.top}px`, "0 0"] }, FLIGHT);
    }
  }, [moment]);

  return [board, capture] as const;
}
