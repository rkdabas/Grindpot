import { describe, expect, it } from "vitest";
import { addDays, formatRange, lastOfMonth, todayIn, weekday } from "./dates";
import { alignToWeek, closedWeeks, weekEnd, weekNumber, weekStartOf, weeksOfMonth } from "./periods";
import { differenceHash, findDuplicate, hammingDistance, isFingerprint } from "./fingerprint";
import { currentStreak, daysNeeded, isRejected, passes, placeByStreak, rankRows, reviewStatus, scorePeriod, type MemberTimeline } from "./scoring";
import { settleMonth, simplifyDebts } from "./settlement";

const timeline = (over: Partial<MemberTimeline> = {}): MemberTimeline => ({
  activeFrom: "2026-11-01",
  activeTo: null,
  checkIns: new Map(),
  pausedDays: new Set(),
  ...over,
});
const done = (...days: string[]) => new Map(days.map((d) => [d, { rejected: false }]));
const week = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"];

describe("dates", () => {
  it("numbers weekdays from Monday", () => {
    expect(weekday("2026-11-23")).toBe(0); // Monday
    expect(weekday("2026-11-29")).toBe(6); // Sunday
  });
  it("does arithmetic across month and year edges", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(lastOfMonth("2028-02")).toBe("2028-02-29");
    expect(formatRange("2026-11-30", "2026-12-06")).toBe("Nov 30 – Dec 6");
  });
  it("computes today in the bet's timezone", () => {
    const instant = new Date("2026-11-27T20:00:00Z"); // 01:30 next day in India
    expect(todayIn("Asia/Kolkata", instant)).toBe("2026-11-28");
    expect(todayIn("America/New_York", instant)).toBe("2026-11-27");
  });
});

describe("scoring", () => {
  it("skips paused days and counts rejected proof as a miss", () => {
    const t = timeline({
      checkIns: new Map([
        ["2026-11-16", { rejected: false }],
        ["2026-11-17", { rejected: false }],
        ["2026-11-18", { rejected: true }],
        ["2026-11-20", { rejected: false }],
        ["2026-11-22", { rejected: false }], // posted on a paused day: ignored
      ]),
      pausedDays: new Set(["2026-11-21", "2026-11-22"]),
    });
    const s = scorePeriod(week, "2026-11-30", t);
    expect(s.eligible).toBe(5); // 16,17,18,19,20
    expect(s.completed).toBe(3);
    expect(s.pct).toBe(60);
    expect(s.days.map((d) => d.status)).toEqual(["done", "done", "rejected", "missed", "done", "paused", "paused"]);
  });

  it("does not count today against you until it is over", () => {
    const s = scorePeriod(week, "2026-11-18", timeline({ checkIns: done("2026-11-16", "2026-11-17") }));
    expect(s).toMatchObject({ eligible: 2, completed: 2, pct: 100, remaining: 5 });
    expect(daysNeeded(s, 70)).toBe(3); // ceil(0.7 * 7) = 5 total, 2 done
  });

  it("ignores days before the member joined", () => {
    const s = scorePeriod(week, "2026-11-30", timeline({ activeFrom: "2026-11-20", checkIns: done("2026-11-20", "2026-11-21") }));
    expect(s).toMatchObject({ eligible: 3, completed: 2, pct: 67 });
  });

  it("treats a fully paused week as exempt", () => {
    const s = scorePeriod(week, "2026-11-30", timeline({ pausedDays: new Set(week) }));
    expect(s.pct).toBeNull();
    expect(passes(s.completed, s.eligible, 70)).toBe(true);
  });

  it("compares against the threshold exactly", () => {
    expect(passes(5, 7, 70)).toBe(true); // 71.4%
    expect(passes(4, 6, 70)).toBe(false); // 66.7%
    expect(passes(7, 10, 70)).toBe(true); // exactly 70%
  });

  it("ranks with ties and puts exempt members last", () => {
    const ranked = rankRows([
      { name: "a", pct: 80, completed: 4 },
      { name: "b", pct: 100, completed: 5 },
      { name: "c", pct: 80, completed: 4 },
      { name: "d", pct: null, completed: 0 },
      { name: "e", pct: 60, completed: 3 },
    ]);
    expect(ranked.map((r) => [r.name, r.rank])).toEqual([["b", 1], ["a", 2], ["c", 2], ["e", 4], ["d", null]]);
  });

  it("keeps streaks through pauses and an unposted today", () => {
    const t = timeline({ checkIns: done("2026-11-16", "2026-11-17", "2026-11-19"), pausedDays: new Set(["2026-11-18"]) });
    expect(currentStreak("2026-11-20", t)).toBe(3);
    expect(currentStreak("2026-11-21", t)).toBe(0); // the 20th was missed
  });

  it("counts a check-in that is still awaiting approval, and shows it as pending", () => {
    const t = timeline({
      checkIns: new Map([
        ["2026-11-16", { rejected: false }],
        ["2026-11-17", { rejected: false, pending: true }],
      ]),
    });
    const s = scorePeriod(week.slice(0, 2), "2026-11-30", t);
    expect(s.days.map((d) => d.status)).toEqual(["done", "pending"]);
    expect(s).toMatchObject({ completed: 2, eligible: 2 });
    expect(currentStreak("2026-11-18", t)).toBe(2);
  });

  it("completes a check-in only when every other member approves it", () => {
    expect(reviewStatus(3, 0, 3, false)).toBe("completed");
    expect(reviewStatus(2, 0, 3, false)).toBe("awaiting");
    expect(reviewStatus(2, 0, 3, true)).toBe("auto"); // week scored without a rejection: it counted
    expect(reviewStatus(0, 2, 3, false)).toBe("rejected");
    expect(reviewStatus(0, 0, 0, false)).toBe("completed"); // nobody else to ask
    expect(reviewStatus(2, 1, 3, false)).toBe("awaiting"); // one dispute isn't enough to reject
  });

  it("places people on the same streak together", () => {
    const placed = placeByStreak([
      { name: "a", streak: 5 },
      { name: "b", streak: 9 },
      { name: "c", streak: 5 },
      { name: "d", streak: 0 },
    ]);
    expect(placed.map((r) => [r.name, r.place])).toEqual([["b", 1], ["a", 2], ["c", 2], ["d", 4]]);
  });

  it("rejects proof when at least half of the others dispute it", () => {
    expect(isRejected(1, 0, 1)).toBe(true); // 2-person bet
    expect(isRejected(1, 1, 2)).toBe(false); // tie with approvals
    expect(isRejected(1, 0, 3)).toBe(false); // 1 of 3 is not half
    expect(isRejected(2, 1, 3)).toBe(true);
    expect(isRejected(0, 0, 3)).toBe(false);
  });
});

describe("periods", () => {
  const bet = { start_date: "2026-10-14", end_date: null }; // a Wednesday, so weeks run Wednesday to Tuesday

  it("counts 7-day weeks from the start date", () => {
    expect(weekStartOf(bet, "2026-10-14")).toBe("2026-10-14");
    expect(weekStartOf(bet, "2026-10-20")).toBe("2026-10-14");
    expect(weekStartOf(bet, "2026-10-21")).toBe("2026-10-21");
    expect(weekStartOf(bet, "2026-11-28")).toBe("2026-11-25");
    expect(weekStartOf(bet, "2026-10-01")).toBe("2026-10-14"); // before the start: week 1
    expect(weekNumber(bet, "2026-11-25")).toBe(7);
    expect(weekEnd("2026-11-25", bet)).toBe("2026-12-01");
    expect(alignToWeek(bet, "2026-10-12")).toBe("2026-10-07"); // the cycle extends backwards for calendar grids
  });

  it("closes a week only after its seventh day", () => {
    expect(closedWeeks(bet, "2026-10-20")).toEqual([]);
    expect(closedWeeks(bet, "2026-10-21")).toEqual(["2026-10-14"]);
    expect(closedWeeks(bet, "2026-10-28")).toEqual(["2026-10-14", "2026-10-21"]);
  });

  it("settles a week in the month it starts in", () => {
    expect(weeksOfMonth(bet, "2026-10")).toEqual(["2026-10-14", "2026-10-21", "2026-10-28"]); // Oct 28 - Nov 3 counts for October
    expect(weeksOfMonth(bet, "2026-11")).toEqual(["2026-11-04", "2026-11-11", "2026-11-18", "2026-11-25"]);
    expect(weeksOfMonth(bet, "2026-09")).toEqual([]);
  });

  it("clips the final week to the bet's end date", () => {
    const ended = { start_date: "2026-11-02", end_date: "2026-11-25" };
    expect(weekEnd("2026-11-23", ended)).toBe("2026-11-25");
    expect(weeksOfMonth(ended, "2026-11").at(-1)).toBe("2026-11-23");
    expect(weeksOfMonth(ended, "2026-12")).toEqual([]);
    expect(closedWeeks(ended, "2026-11-26").at(-1)).toBe("2026-11-23");
    expect(closedWeeks(ended, "2027-01-01")).toHaveLength(4);
  });
});

describe("duplicate photos", () => {
  const grid = (f: (x: number, y: number) => number) => Array.from({ length: 16 * 17 }, (_, i) => f(i % 17, Math.floor(i / 17)));
  const photo = grid((x, y) => (x * 37 + y * 11) % 255);

  it("fingerprints a 17x16 grid as 256 bits", () => {
    const h = differenceHash(photo);
    expect(isFingerprint(h)).toBe(true);
    expect(hammingDistance(h, h)).toBe(0);
  });

  it("matches a slightly altered copy but not a different picture", () => {
    const original = differenceHash(photo);
    const recompressed = differenceHash(photo.map((v, i) => v + ((i * 7) % 3) - 1)); // small noise
    const different = differenceHash(grid((x, y) => (x * 5 + y * 53) % 255));
    expect(hammingDistance(original, recompressed)).toBeLessThanOrEqual(12);
    expect(findDuplicate(recompressed, [{ proof_hash: original }])).toBeTruthy();
    expect(findDuplicate(different, [{ proof_hash: original }, { proof_hash: null }])).toBeUndefined();
  });
});

describe("settlement", () => {
  const m = (userId: string, failedWeeks: number, completedDays: number, eligibleDays = 28) => ({
    userId,
    name: userId,
    failedWeeks,
    penalties: failedWeeks * 100,
    eligibleDays,
    completedDays,
  });

  it("splits the pool between clean-sheet members", () => {
    const s = settleMonth([m("ann", 0, 27), m("bob", 2, 15), m("cat", 0, 25), m("dan", 1, 19)]);
    expect(s.pool).toBe(300);
    expect(s.rule).toBe("clean_sheet");
    expect(s.members.find((x) => x.userId === "ann")).toMatchObject({ payout: 150, net: 150 });
    expect(s.members.find((x) => x.userId === "bob")).toMatchObject({ payout: 0, net: -200 });
    const paid = s.transfers.reduce((sum, t) => sum + t.amount, 0);
    expect(paid).toBe(300);
    expect(s.transfers.every((t) => t.from === "bob" || t.from === "dan")).toBe(true);
  });

  it("falls back to the best scorer when everyone failed a week", () => {
    const s = settleMonth([m("ann", 1, 24), m("bob", 2, 15)]);
    expect(s.rule).toBe("top_score");
    expect(s.members.find((x) => x.userId === "ann")).toMatchObject({ payout: 300, net: 200 });
    expect(s.transfers).toEqual([{ from: "bob", to: "ann", amount: 200 }]);
  });

  it("hands leftover units to the best scorer first", () => {
    const s = settleMonth([m("ann", 0, 28), m("bob", 0, 26), m("cat", 0, 27), { ...m("dan", 1, 10), penalties: 100 }]);
    expect(s.members.map((x) => x.payout)).toEqual([34, 33, 33, 0]);
  });

  it("moves no money when nobody failed", () => {
    const s = settleMonth([m("ann", 0, 28), m("bob", 0, 20)]);
    expect(s).toMatchObject({ pool: 0, rule: "none", transfers: [] });
  });

  it("does not pay members who were never scored", () => {
    const s = settleMonth([m("ann", 0, 0, 0), m("bob", 1, 3, 7), m("cat", 0, 7, 7)]);
    expect(s.members.find((x) => x.userId === "ann")!.payout).toBe(0);
    expect(s.members.find((x) => x.userId === "cat")!.payout).toBe(100);
  });

  it("simplifies debts into few transfers", () => {
    const t = simplifyDebts([["a", -50], ["b", -50], ["c", 100]]);
    expect(t).toEqual([{ from: "a", to: "c", amount: 50 }, { from: "b", to: "c", amount: 50 }]);
  });
});
