// Who does what in a bet. Pure functions.
//
//  - Until a bet has an inspector, its creator owns it (rules, pauses, settings, deleting it) and
//    members review each other's check-ins.
//  - A bet can have one inspector. From the day they accept, they alone approve or reject check-ins,
//    and they own the bet: every right the creator had moves to them, and the creator is a normal member.
//  - The inspector chooses whether to take part. If they do, they're scored like everyone else and
//    their own check-ins are reviewed by the other members (nobody approves their own proof).
//    If they don't, their days stop counting: no score, no penalty, no reminders.

import { addDays, type Day } from "./dates";

export interface BetRoles {
  created_by: string;
  inspector_id: string | null;
  inspector_since: Day | null;
}

export interface MemberDates {
  user_id: string;
  joined_on: Day;
  /** Last day their days count, or null while playing. */
  active_until: Day | null;
}

/** The person with the bet's rights: the inspector once there is one, otherwise the creator. */
export const ownerOf = (bet: BetRoles): string => bet.inspector_id ?? bet.created_by;
export const isOwner = (bet: BetRoles, userId: string) => ownerOf(bet) === userId;
export const isInspector = (bet: BetRoles, userId: string) => bet.inspector_id === userId;

/** Whether the member is taking part right now (an inspector who sits out is not). */
export const isPlaying = (m: Pick<MemberDates, "active_until">) => m.active_until === null;

/** Whether the member's days count on `day`. */
export const playsOn = (m: MemberDates, day: Day) => m.joined_on <= day && (m.active_until === null || day <= m.active_until);

/** Whether the member had any counting day from `from` on (used to leave sit-out inspectors off boards and scores). */
export const playedSince = (m: MemberDates, from: Day) =>
  m.active_until === null || (m.active_until >= from && m.active_until >= m.joined_on);

/**
 * Who reviews a check-in. From the day a bet has an inspector, the inspector alone reviews everyone else's
 * check-ins; the inspector's own check-ins, and check-ins from before there was an inspector, are reviewed
 * by every other member who had joined by that day.
 */
export function reviewersOf(checkIn: { user_id: string; day: Day }, bet: BetRoles, members: Pick<MemberDates, "user_id" | "joined_on">[]): string[] {
  if (bet.inspector_id && bet.inspector_since && checkIn.user_id !== bet.inspector_id && checkIn.day >= bet.inspector_since) {
    return [bet.inspector_id];
  }
  return members.filter((m) => m.user_id !== checkIn.user_id && m.joined_on <= checkIn.day).map((m) => m.user_id);
}

/**
 * When an inspector chooses not to take part, the last day that still counts for them.
 * Days they already played stay counted (so nobody can sit out to dodge a bad week); someone who
 * never checked in was only there to inspect, so none of their days count.
 */
export function sitOutFrom(today: Day, joinedOn: Day, hasCheckedIn: boolean): Day {
  return hasCheckedIn ? addDays(today, -1) : addDays(joinedOn, -1);
}
