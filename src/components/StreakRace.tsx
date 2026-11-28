// The leaderboard as a race: one lane per member, with their avatar as far along the track as their current streak.
// People on the same streak share a place (1st, 1st, 3rd…) and stand at the same spot in their lanes.

import { placeByStreak } from "@/domain/scoring";
import { avatarMap } from "@/server/avatars";
import { Avatar, cx } from "./ui";

interface Runner {
  id: string;
  name: string;
  streak: number;
}

const MEDAL: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
const RING: Record<number, string> = { 1: "#f6c445", 2: "#c3c7d6", 3: "#e0a06b" };
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const AVATAR = 40;

export async function StreakRace({ runners, meId }: { runners: Runner[]; meId: string }) {
  const avatars = await avatarMap();
  const placed = placeByStreak(runners);
  const tied = (place: number) => placed.filter((r) => r.place === place).length > 1;
  const leader = Math.max(1, ...runners.map((r) => r.streak));
  const nobody = runners.every((r) => r.streak === 0);

  return (
    <div>
      <ol className="space-y-2.5">
        {placed.map((r, i) => {
          const me = r.id === meId;
          const pct = (r.streak / leader) * 100;
          return (
            <li key={r.id} className="grid grid-cols-[3.25rem_minmax(0,1fr)_4.5rem] items-center gap-2 sm:grid-cols-[4rem_minmax(0,1fr)_6rem] sm:gap-3">
              <div className="text-center leading-tight">
                <div className="text-xl" aria-hidden>{MEDAL[r.place] ?? "🏃"}</div>
                <div className="text-[11px] font-extrabold text-muted">
                  {ordinal(r.place)}
                  {tied(r.place) ? " =" : ""}
                </div>
              </div>

              <div className={cx("clay-inset relative h-14 rounded-full", me && "ring-2 ring-accent/30")}>
                {/* start line, dashed lane and finish flag */}
                <span aria-hidden className="absolute inset-y-2 left-3 w-0.5 rounded-full bg-muted/25" />
                <span aria-hidden className="absolute inset-x-6 top-1/2 border-t-2 border-dashed border-muted/15" />
                <span aria-hidden className="absolute top-1/2 right-2 -translate-y-1/2 text-base">🏁</span>
                {/* the inset keeps the leader inside the lane, just before the flag */}
                <div className="absolute inset-y-0 left-1.5" style={{ right: `calc(2rem + ${AVATAR}px)` }}>
                  <span
                    className="absolute top-1/2 w-max -translate-y-1/2"
                    style={{ left: `${pct}%`, animation: `race-run 1.4s cubic-bezier(.2,.8,.2,1) ${i * 80}ms both` }}
                    title={`${r.name}: ${r.streak}-day streak`}
                  >
                    <Avatar id={r.id} name={r.name} size={AVATAR} src={avatars.get(r.id) ?? null} ring={me ? "var(--accent)" : RING[r.place] ?? "#ffffff"} />
                  </span>
                </div>
              </div>

              <div className="min-w-0 text-right leading-tight">
                <div className="text-base font-extrabold tabular-nums">🔥 {r.streak}</div>
                <div className={cx("truncate text-xs", me ? "font-bold text-accent" : "text-muted")}>{me ? "You" : r.name.split(" ")[0]}</div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-xs text-muted">
        {nobody
          ? "Nobody is on a streak yet. Check in today to take the lead!"
          : "Streak = check-ins in a row up to today. Paused days don't break it; a missed or rejected day resets it. Same streak, same place (marked =)."}
      </p>
    </div>
  );
}
