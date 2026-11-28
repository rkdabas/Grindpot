// Which weeks exist for a bet and when they close.
//
//  - Weeks are 7-day blocks counted from the bet's start date: week 1 is the start date plus the next
//    6 days, week 2 the 7 days after that, and so on. A bet that starts on a Thursday has Thursday-Wednesday weeks.
//  - The last week is cut short at the bet's end date, if it has one.

import { addDays, diffDays, FAR_FUTURE, minDay, type Day } from "./dates";

export interface BetPeriod {
  start_date: Day;
  end_date: Day | null;
}

const mod7 = (n: number) => ((n % 7) + 7) % 7;

/** The start of the 7-day cycle `day` falls in. Also works for days before the bet starts (used for calendar grids). */
export const alignToWeek = (bet: BetPeriod, day: Day): Day => addDays(day, -mod7(diffDays(day, bet.start_date)));

/** The start of the bet week containing `day`. Days before the bet starts map to week 1. */
export const weekStartOf = (bet: BetPeriod, day: Day): Day => (day <= bet.start_date ? bet.start_date : alignToWeek(bet, day));

/** 1-based week number. */
export const weekNumber = (bet: BetPeriod, weekStart: Day): number => Math.floor(diffDays(weekStart, bet.start_date) / 7) + 1;

export const weekEnd = (weekStart: Day, bet: BetPeriod): Day => minDay(addDays(weekStart, 6), bet.end_date ?? FAR_FUTURE);

/** Week starts whose last day is before `today`, i.e. weeks that can be finalized. */
export function closedWeeks(bet: BetPeriod, today: Day): Day[] {
  const out: Day[] = [];
  for (let ws = bet.start_date; ; ws = addDays(ws, 7)) {
    if (bet.end_date && ws > bet.end_date) break;
    if (weekEnd(ws, bet) >= today) break;
    out.push(ws);
  }
  return out;
}
