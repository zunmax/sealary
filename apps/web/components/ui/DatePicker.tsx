"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarBlank, CaretLeft, CaretRight } from "@phosphor-icons/react/ssr";
import {
  addDays,
  addMonths,
  clampDay,
  formatDay,
  formatDayInFull,
  formatMonth,
  localDay,
  monthWeeks,
  weekday,
} from "@/lib/calendar";
import { useAnchoredPopover } from "@/lib/use-anchored-popover";
import { Icon } from "./Icon";
import styles from "./DatePicker.module.css";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export type DayChoice = {
  label: string;
  /** The chosen day, and the first and last that can be chosen, as "YYYY-MM-DD". */
  value: string;
  min: string;
  max: string;
  disabled?: boolean;
  onChange: (day: string) => void;
};

type DatePickerProps = DayChoice & {
  className?: string;
  /** What the button shows; the day and a calendar icon when left out. */
  children?: React.ReactNode;
  /** The id of a visible label; without one the button is named by `label` and the day. */
  labelId?: string;
  id?: string;
};

/** A button that opens a calendar in the app's theme. In the calendar the arrow keys move by a day or a week, Home and End
within the week, and Page Up and Page Down by a month. */
export function DatePicker({
  label,
  value,
  min,
  max,
  disabled = false,
  onChange,
  className,
  children,
  labelId,
  id,
}: DatePickerProps) {
  const fieldRef = useRef<HTMLButtonElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const ownId = useId();
  const buttonId = id ?? ownId;
  const calendarId = `${buttonId}-calendar`;
  /** The day the keyboard is on; its month is the one shown. */
  const [active, setActive] = useState(value);
  /** Set when the focus should follow `active`, which the month buttons do not ask for. */
  const follow = useRef(false);
  const open = useAnchoredPopover(fieldRef, calendarRef, "fill", () => {
    follow.current = true;
    setActive(clampDay(value, min, max));
  });

  useEffect(() => {
    if (!open || !follow.current) return;
    follow.current = false;
    /** Scrolling the page to the day would close the calendar. */
    calendarRef.current
      ?.querySelector<HTMLElement>(`[data-day="${active}"]`)
      ?.focus({ preventScroll: true });
  }, [active, open]);

  const choose = (day: string) => {
    calendarRef.current?.hidePopover();
    fieldRef.current?.focus({ preventScroll: true });
    onChange(day);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const moves: Record<string, string> = {
      ArrowLeft: addDays(active, -1),
      ArrowRight: addDays(active, 1),
      ArrowUp: addDays(active, -7),
      ArrowDown: addDays(active, 7),
      Home: addDays(active, -weekday(active)),
      End: addDays(active, 6 - weekday(active)),
      PageUp: addMonths(active, -1),
      PageDown: addMonths(active, 1),
    };
    const next = moves[event.key];
    if (!next) return;
    event.preventDefault();
    const day = clampDay(next, min, max);
    if (day === active) return;
    follow.current = true;
    setActive(day);
  };

  const month = active.slice(0, 7);
  const today = localDay(new Date());

  /** `aria-disabled` keeps the focus on a button that has just reached the last month. */
  const turnButton = (name: string, icon: typeof CaretLeft, months: -1 | 1, canTurn: boolean) => (
    <button
      type="button"
      className={`btn btn-quiet btn-sm btn-icon ${styles.turn}`}
      aria-label={name}
      aria-disabled={!canTurn}
      onClick={() => canTurn && setActive(clampDay(addMonths(active, months), min, max))}
    >
      <Icon icon={icon} size={16} />
    </button>
  );

  return (
    <>
      <button
        ref={fieldRef}
        id={buttonId}
        type="button"
        className={className}
        aria-labelledby={labelId ? `${labelId} ${buttonId}` : undefined}
        aria-label={labelId ? undefined : `${label}, ${formatDayInFull(value)}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        popoverTarget={calendarId}
      >
        {children ?? (
          <>
            <span className="num">{formatDay(value)}</span>
            <Icon icon={CalendarBlank} size={16} />
          </>
        )}
      </button>
      <div
        ref={calendarRef}
        id={calendarId}
        className={`menu ${styles.calendar}`}
        popover="auto"
        role="dialog"
        aria-label={label}
      >
        <div className={styles.head}>
          {turnButton("Previous month", CaretLeft, -1, month > min.slice(0, 7))}
          <span aria-live="polite">{formatMonth(active)}</span>
          {turnButton("Next month", CaretRight, 1, month < max.slice(0, 7))}
        </div>
        <table
          className={styles.days}
          role="grid"
          aria-label={formatMonth(active)}
          onKeyDown={onKeyDown}
        >
          <thead>
            <tr>
              {WEEKDAYS.map((name) => (
                <th key={name} scope="col" abbr={name}>
                  {name.slice(0, 2)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthWeeks(active).map((week) => (
              <tr key={week[0]}>
                {week.map((day) => (
                  <td key={day} role="gridcell" aria-selected={day === value}>
                    <button
                      type="button"
                      className="num"
                      data-day={day}
                      data-outside={!day.startsWith(month) || undefined}
                      tabIndex={day === active ? 0 : -1}
                      aria-label={formatDayInFull(day)}
                      aria-current={day === today ? "date" : undefined}
                      disabled={day < min || day > max}
                      onClick={() => choose(day)}
                    >
                      {Number(day.slice(8))}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
