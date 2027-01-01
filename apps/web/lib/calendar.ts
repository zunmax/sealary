/** Calendar days as "YYYY-MM-DD" text, which sorts in date order. They are counted in UTC, where every day has 24 hours. */
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);
const pad = (part: number) => String(part).padStart(2, "0");

/** The time now, in Unix seconds. */
export const nowSeconds = () => Math.floor(Date.now() / 1000);

/** The day `d` falls on in the reader's time zone. */
export const localDay = (d: Date) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");

export const clampDay = (day: string, min: string, max: string) =>
  day < min ? min : day > max ? max : day;

export function addDays(day: string, days: number): string {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

/** The same day of the month `months` away, or that month's last day when it is shorter. */
export function addMonths(day: string, months: number): string {
  const d = utc(day);
  const date = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
  d.setUTCDate(Math.min(date, d.getUTCDate()));
  return fromUtc(d);
}

/** Where `day` is in its week, from 0 for Monday to 6 for Sunday. */
export const weekday = (day: string) => (utc(day).getUTCDay() + 6) % 7;

/** The six weeks, each from Monday, that hold the month of `day`, with the days of its neighbours that fill them. */
export function monthWeeks(day: string): string[][] {
  const first = `${day.slice(0, 7)}-01`;
  const monday = addDays(first, -weekday(first));
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, i) => addDays(monday, week * 7 + i)),
  );
}

const dayFormat = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  return (day: string) => format.format(utc(day));
};
/** A day such as "Wed, 23 Dec 2026". */
export const formatDay = dayFormat({
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});
/** A day in full, such as "Wednesday, 23 December 2026", for screen readers. */
export const formatDayInFull = dayFormat({
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
/** The weekday of a day, such as "Wednesday". */
export const formatWeekday = dayFormat({ weekday: "long" });
/** The month of a day, such as "December 2026". */
export const formatMonth = dayFormat({ month: "long", year: "numeric" });
