// Calendar helpers. A "Day" is a plain YYYY-MM-DD string in the bet's timezone.
// All arithmetic is done on UTC midnights, so DST never shifts a day.

export type Day = string;
export type Month = string; // YYYY-MM

const DAY_MS = 86_400_000;
export const FAR_FUTURE: Day = "9999-12-31";

export function parseDay(d: Day): number {
  const [y, m, dd] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, dd);
}

function fromEpoch(ms: number): Day {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isValidDay(s: unknown): s is Day {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromEpoch(parseDay(s)) === s;
}

export function addDays(d: Day, n: number): Day {
  return fromEpoch(parseDay(d) + n * DAY_MS);
}

export function diffDays(a: Day, b: Day): number {
  return Math.round((parseDay(a) - parseDay(b)) / DAY_MS);
}

export const minDay = (a: Day, b: Day): Day => (a < b ? a : b);
export const maxDay = (a: Day, b: Day): Day => (a > b ? a : b);

/** 0 = Monday … 6 = Sunday. */
export function weekday(d: Day): number {
  return (new Date(parseDay(d)).getUTCDay() + 6) % 7;
}

export function daysBetween(from: Day, to: Day): Day[] {
  const out: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export const monthOf = (d: Day): Month => d.slice(0, 7);
export const firstOfMonth = (m: Month): Day => `${m}-01`;

export function lastOfMonth(m: Month): Day {
  const [y, mm] = m.split("-").map(Number);
  return fromEpoch(Date.UTC(y, mm, 0));
}

export function addMonths(m: Month, n: number): Month {
  const [y, mm] = m.split("-").map(Number);
  return fromEpoch(Date.UTC(y, mm - 1 + n, 1)).slice(0, 7);
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The calendar day it currently is in `tz`. */
export function todayIn(tz: string, now: Date): Day {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The hour (0-23) it currently is in `tz`. */
export function hourIn(tz: string, now: Date): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(now);
  return Number(h);
}

const fmt = (d: Day, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts }).format(new Date(parseDay(d)));

/** "Mon, Nov 23" */
export const formatDay = (d: Day) => fmt(d, { weekday: "short", month: "short", day: "numeric" });
/** "Nov 23" */
export const formatShort = (d: Day) => fmt(d, { month: "short", day: "numeric" });
/** "M", "T", … */
export const weekdayLetter = (d: Day) => fmt(d, { weekday: "narrow" });
/** "Mon", "Tue", … */
export const weekdayShort = (d: Day) => fmt(d, { weekday: "short" });
/** "Monday", "Tuesday", … */
export const weekdayLong = (d: Day) => fmt(d, { weekday: "long" });

/** "Nov 16 – 22" or "Nov 30 – Dec 6" */
export function formatRange(from: Day, to: Day): string {
  if (monthOf(from) === monthOf(to)) return `${formatShort(from)} – ${Number(to.slice(8))}`;
  return `${formatShort(from)} – ${formatShort(to)}`;
}

/** "November 2026" */
export const formatMonth = (m: Month) =>
  fmt(firstOfMonth(m), { month: "long", year: "numeric" });
