"use client";

import { useEffect, useEffectEvent, useId, useRef } from "react";
import { TokenLogo } from "@/components/ui/TokenLogo";
import { formatStroops, wholeCents } from "@/lib/format";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./CoinSheet.module.css";

/** One coin to choose: a token on one network, or in one balance. */
type CoinChoice<Id> = {
  id: Id;
  token: React.ComponentProps<typeof TokenLogo>["token"];
  networkLogo?: string;
  name: string;
  detail: string;
  /** In stroops: `null` while it is being read, missing when it is not known. */
  amount?: bigint | null;
};

type CoinSheetProps<Id> = {
  title: string;
  choices: CoinChoice<Id>[];
  selected: Id;
  /** The button that opened the sheet, which gets the focus back; `null` while the sheet is closed. */
  opener: HTMLButtonElement | null;
  onChoose: (id: Id) => void;
  onClose: () => void;
  /** The card that the sheet rises over. */
  children: React.ReactNode;
};

/** The share of its own height the sheet has to be dragged down to close. */
const CLOSING_DRAG = 0.25;

/** Wraps a card, and lets a sheet with a choice of coins rise over it from the bottom while the card steps back. */
export function CoinSheet<Id extends string | number>({
  title,
  choices,
  selected,
  opener,
  onChoose,
  onClose,
  children,
}: CoinSheetProps<Id>) {
  const open = opener !== null;
  const stageRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);
  /** Where a drag started, in window pixels; `null` while nothing is dragged. */
  const dragStart = useRef<number | null>(null);
  const titleId = useId();
  const isStill = useReducedMotion();

  const show = useEffectEvent(() => {
    (currentRef.current ?? sheetRef.current)?.focus({ preventScroll: true });
    stageRef.current?.scrollIntoView({
      block: "nearest",
      behavior: isStill ? "instant" : "smooth",
    });
  });

  useEffect(() => {
    if (!opener) return;
    show();
    const layer = layerRef.current;
    return () => {
      if (layer?.contains(document.activeElement)) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") return onClose();
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("li > button")];
    const at = rows.findIndex((row) => row === document.activeElement);
    rows[Math.min(Math.max(at + step, 0), rows.length - 1)]?.focus();
  };

  /** Closes once the focus has moved elsewhere on the page. Switching to another window also blurs, and keeps it open. */
  const onBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (open && document.hasFocus() && !event.currentTarget.contains(event.relatedTarget))
      onClose();
  };

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = event.clientY;
  };

  const drag = (event: React.PointerEvent) => {
    if (dragStart.current === null || !sheetRef.current) return;
    const { style } = sheetRef.current;
    style.transition = "none";
    style.translate = `0 ${Math.max(event.clientY - dragStart.current, 0)}px`;
  };

  /** Hands the sheet back to its stylesheet, which moves it home, or on down when it closes. */
  const endDrag = (event: React.PointerEvent, isDropped: boolean) => {
    const sheet = sheetRef.current;
    if (dragStart.current === null || !sheet) return;
    const distance = event.clientY - dragStart.current;
    dragStart.current = null;
    sheet.style.transition = "";
    sheet.style.translate = "";
    if (isDropped && distance > sheet.offsetHeight * CLOSING_DRAG) onClose();
  };

  return (
    <div ref={stageRef} className={styles.stage} data-open={open}>
      <div className={styles.behind} inert={open}>
        {children}
      </div>
      <div
        ref={layerRef}
        className={styles.layer}
        role="dialog"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      >
        <button
          type="button"
          className={styles.scrim}
          tabIndex={-1}
          aria-label="Close"
          onClick={onClose}
        />
        {/** It can take the focus, so a press on its empty parts does not count as leaving it. */}
        <div ref={sheetRef} className={styles.sheet} tabIndex={-1}>
          <div
            className={styles.handle}
            onPointerDown={startDrag}
            onPointerMove={drag}
            onPointerUp={(event) => endDrag(event, true)}
            onPointerCancel={(event) => endDrag(event, false)}
          >
            <b id={titleId}>{title}</b>
          </div>
          <ul className={`scroll ${styles.list}`}>
            {choices.map(({ id, token, networkLogo, name, detail, amount }) => {
              const isCurrent = id === selected;
              return (
                <li key={id}>
                  <button
                    ref={isCurrent ? currentRef : undefined}
                    type="button"
                    className={styles.choice}
                    aria-current={isCurrent || undefined}
                    onClick={() => {
                      if (!isCurrent) onChoose(id);
                      onClose();
                    }}
                  >
                    <TokenLogo token={token} size={36} networkLogo={networkLogo} />
                    <span className={styles.name}>
                      <b>{name}</b>
                      <span>{detail}</span>
                    </span>
                    {amount !== undefined && (
                      <span className="num">
                        {amount === null ? "…" : formatStroops(wholeCents(amount))}
                      </span>
                    )}
                    <span className={styles.mark} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
