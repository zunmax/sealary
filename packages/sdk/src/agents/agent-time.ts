const twoDigits = (part: number) => String(Math.floor(part)).padStart(2, "0");

/** A time as an agent reads it: in this computer's time zone, so that its day is the user's, and with the distance from
UTC, such as "2026-12-26T00:26+08:00". */
export function agentTime(unixSeconds: number): string {
  const time = new Date(unixSeconds * 1000);
  /** `getTimezoneOffset` counts the minutes from local time to UTC, so it is negative east of it. */
  const ahead = -time.getTimezoneOffset();
  const local = new Date(time.getTime() + ahead * 60_000).toISOString().slice(0, 16);
  const distance = Math.abs(ahead);
  return `${local}${ahead < 0 ? "-" : "+"}${twoDigits(distance / 60)}:${twoDigits(distance % 60)}`;
}
