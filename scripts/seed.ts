// Demo data: four friends, two bets, ~6 weeks of history with proof photos, approvals, house rules, disputes,
// paused days and a couple of profile photos. Photos past the retention window are shown as deleted, like in real use.
// Only touches @demo.test accounts and their bets, so your own data is left alone.
//   npm run seed            (uses your machine's timezone)
//   SEED_TZ=Asia/Kolkata npm run seed

import { randomBytes } from "node:crypto";
import { deflateSync, crc32 } from "node:zlib";
import { addDays, daysBetween, formatRange, todayIn, type Day } from "../src/domain/dates";
import { now } from "../src/server/clock";
import { all, run, tx } from "../src/server/db";
import { newId } from "../src/server/ids";
import { runJobsForBet } from "../src/server/jobs";
import { notify } from "../src/server/notify";
import { weekStartOf } from "../src/domain/periods";
import { hashPassword } from "../src/server/password";
import { createBet, createUser, getBet, insertCheckIn, insertPause, setAvatarPath, setVote } from "../src/server/repo";
import { deleteImage, PROOF_RETENTION_DAYS, saveImage, saveProof } from "../src/server/storage";

process.env.EMAIL_LOG = "0";

// ---------- tiny deterministic RNG ----------
let seed = 20261127;
const rand = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

// ---------- placeholder proof photos (PNG, no dependencies) ----------
function png(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Uint8Array {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), row + 1 + x * 3);
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function proofImage(hue: [number, number, number]): Uint8Array {
  const [r, g, b] = hue;
  const cx = 120 + rand() * 240;
  const cy = 70 + rand() * 130;
  const rad = 40 + rand() * 40;
  const tilt = rand() * 0.6 + 0.2;
  return png(480, 300, (x, y) => {
    const t = (x + y * tilt) / 700;
    const inCircle = (x - cx) ** 2 + (y - cy) ** 2 < rad * rad;
    const stripe = Math.floor((x + y) / 28) % 2 === 0 ? 1 : 0.92;
    const k = inCircle ? 1.25 : (0.55 + t * 0.45) * stripe;
    return [Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k)];
  });
}

/** A cute clay-style face for demo avatars. */
function faceImage(bg: [number, number, number], skin: [number, number, number], hair: [number, number, number]): Uint8Array {
  const S = 160;
  return png(S, S, (x, y) => {
    const dx = x - S / 2;
    const dy = y - S / 2 - 6;
    const head = dx * dx + dy * dy < 46 * 46;
    const hairCap = head && dy < -14 + Math.abs(dx) * 0.15;
    const eye = (Math.hypot(x - 63, y - 82) < 5 || Math.hypot(x - 97, y - 82) < 5);
    const smile = Math.abs(Math.hypot(dx, y - 92) - 18) < 2.6 && y > 96;
    const blush = Math.hypot(x - 54, y - 98) < 7 || Math.hypot(x - 106, y - 98) < 7;
    const shade = 1 - Math.max(0, (dx + dy) / 220); // soft light from the top-left
    const c = !head ? bg : eye || smile ? [60, 40, 70] : hairCap ? hair : blush ? [255, 160, 170] : skin;
    const k = head ? shade : 1 - y / 900;
    return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
  });
}

const fakeFingerprint = () => randomBytes(32).toString("hex");

async function main() {
  // ---------- reset previous demo data ----------
  const demoUsers = (await all<{ id: string }>("SELECT id FROM users WHERE email LIKE '%@demo.test'")).map((u) => u.id);
  if (demoUsers.length) {
    const marks = demoUsers.map(() => "?").join(",");
    const files = await all<{ path: string | null }>(
      `SELECT proof_path AS path FROM check_ins WHERE bet_id IN (SELECT id FROM bets WHERE created_by IN (${marks}))
       UNION ALL SELECT avatar_path FROM users WHERE id IN (${marks})`,
      ...demoUsers, ...demoUsers,
    );
    for (const f of files) await deleteImage(f.path).catch(() => {});
    // Delete everything that belongs to demo users and their bets, child tables first (no reliance on cascades).
    const bets = `(SELECT id FROM bets WHERE created_by IN (${marks}))`;
    const u = demoUsers;
    await tx(async () => {
      await run(`DELETE FROM check_in_votes WHERE voter_id IN (${marks}) OR check_in_id IN (SELECT id FROM check_ins WHERE user_id IN (${marks}) OR bet_id IN ${bets})`, ...u, ...u, ...u);
      await run(`DELETE FROM check_ins WHERE user_id IN (${marks}) OR bet_id IN ${bets}`, ...u, ...u);
      for (const t of ["pauses", "bet_rules", "week_results", "week_finalizations", "pool_settlements", "settle_approvals"]) {
        await run(`DELETE FROM ${t} WHERE bet_id IN ${bets}`, ...u);
      }
      await run(`DELETE FROM memberships WHERE user_id IN (${marks}) OR bet_id IN ${bets}`, ...u, ...u);
      await run(`DELETE FROM notifications WHERE user_id IN (${marks}) OR bet_id IN ${bets}`, ...u, ...u);
      await run(`DELETE FROM bets WHERE created_by IN (${marks})`, ...u);
      for (const t of ["email_outbox", "sessions"]) await run(`DELETE FROM ${t} WHERE user_id IN (${marks})`, ...u);
      await run(`DELETE FROM users WHERE id IN (${marks})`, ...u);
    });
  }

  // ---------- people ----------
  const tz = process.env.SEED_TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = todayIn(tz, now());
  const password = hashPassword("demo1234");

  const people = {
    aarav: { name: "Aarav Mehta", hue: [91, 76, 240] as [number, number, number] },
    meera: { name: "Meera Iyer", hue: [229, 72, 77] as [number, number, number] },
    kabir: { name: "Kabir Singh", hue: [31, 163, 92] as [number, number, number] },
    zoya: { name: "Zoya Khan", hue: [245, 158, 11] as [number, number, number] },
  };
  type Who = keyof typeof people;
  const id = {} as Record<Who, string>;
  for (const [key, p] of Object.entries(people) as [Who, (typeof people)[Who]][]) {
    id[key] = await createUser(p.name, `${key}@demo.test`, password);
  }

  // Two of the four have profile photos; the others show their initials.
  await setAvatarPath(id.aarav, (await saveImage("avatars", id.aarav, faceImage([196, 186, 255], [255, 214, 180], [70, 50, 40]))).path);
  await setAvatarPath(id.zoya, (await saveImage("avatars", id.zoya, faceImage([255, 214, 170], [236, 188, 150], [40, 30, 30]))).path);

  // ---------- bet builder ----------
  interface Plan {
    name: string;
    goal: string;
    admin: Who;
    members: { who: Who; joinedOffset?: number; goal?: string }[];
    /** Days ago the bet started. Weeks are 7-day blocks from that day, so this also sets where today falls in its week. */
    daysBack: number;
    threshold: number;
    penalty: number;
    requireProof: boolean;
    allowScreenshots?: boolean;
    rules: string[];
  }

  async function buildBet(plan: Plan) {
    const start = addDays(today, -plan.daysBack);
    const betId = await createBet(id[plan.admin], {
      name: plan.name,
      goal: plan.goal,
      start_date: start,
      end_date: null,
      timezone: tz,
      threshold_pct: plan.threshold,
      penalty_amount: plan.penalty,
      currency: "₹",
      allow_screenshots: plan.allowScreenshots ? 1 : 0,
      require_proof: plan.requireProof ? 1 : 0,
      reminder_hour: 20,
    }, plan.rules);
    // Backdate the bet and its rules so the history looks real.
    await run("UPDATE bets SET created_at = ? WHERE id = ?", `${addDays(start, -2)}T10:00:00.000Z`, betId);
    await run("UPDATE bet_rules SET created_at = ? WHERE bet_id = ?", `${addDays(start, -2)}T10:05:00.000Z`, betId);
    for (const m of plan.members) {
      const joined = addDays(start, m.joinedOffset ?? 0);
      await run(
        `INSERT INTO memberships (bet_id, user_id, role, goal, joined_on) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (bet_id, user_id) DO UPDATE SET joined_on = excluded.joined_on, goal = excluded.goal`,
        betId, id[m.who], m.who === plan.admin ? "admin" : "member", m.goal ?? null, joined,
      );
    }
    return { betId, start };
  }

  const photoCutoff = addDays(today, -PROOF_RETENTION_DAYS);
  async function checkIn(betId: string, who: Who, day: Day, note: string | null, withPhoto: boolean, hour = 7 + Math.floor(rand() * 13)) {
    const ciId = newId();
    // Photos older than the retention window would already be deleted, so only store recent ones.
    const proof = withPhoto && day > photoCutoff ? await saveProof(betId, proofImage(people[who].hue)) : null;
    await insertCheckIn({
      id: ciId, bet_id: betId, user_id: id[who], day, note,
      proof_path: proof?.path ?? null, proof_mime: proof?.mime ?? null,
      proof_source: withPhoto ? "camera" : null, proof_hash: withPhoto ? fakeFingerprint() : null,
    });
    const created = new Date(`${day}T${String(hour).padStart(2, "0")}:${String(Math.floor(rand() * 60)).padStart(2, "0")}:00Z`);
    await run("UPDATE check_ins SET created_at = ?, proof_removed_at = ? WHERE id = ?", created.toISOString(), withPhoto && !proof ? `${addDays(day, PROOF_RETENTION_DAYS)}T00:40:00.000Z` : null, ciId);
    return ciId;
  }

  /** Everyone else approves older check-ins; recent ones are still collecting approvals. */
  async function review(betId: string, ciId: string, who: Who, day: Day, voters: Who[]) {
    const p = day < addDays(today, -3) ? 0.93 : day < today ? 0.6 : 0.3;
    for (const v of voters) if (v !== who && rand() < p) await setVote(ciId, id[v], "approve");
  }

  // ---------- bet 1: gym ----------
  const gym = await buildBet({
    name: "Gym every day 💪",
    goal: "30+ minutes of exercise. Post a gym selfie or a watch screenshot.",
    admin: "aarav",
    members: [
      { who: "aarav", goal: "Push/pull/legs split" },
      { who: "meera", goal: "Morning runs + yoga" },
      { who: "kabir" },
      { who: "zoya", joinedOffset: 2, goal: "Swimming, 40 laps" },
    ],
    daysBack: 7 * 6 + 3, // today is day 4 of week 7
    threshold: 70,
    penalty: 200,
    requireProof: true,
    rules: [
      "The photo must show you at the gym or your workout summary.",
      "30 minutes minimum. Warm-up and stretching don't count.",
      "Screenshots from a fitness app are fine, but they must show today's date.",
    ],
  });
  const gymNotes = ["Leg day 🦵", "5k in 27 min", "Chest + triceps", "Rainy, did it at home", "New PR on deadlift!", "Yoga flow", "Quick HIIT", "", "", ""];
  const gymPlan = { aarav: 0.95, meera: 0.86, kabir: 0.6, zoya: 0.8 } as Record<Who, number>;

  // Only the creator (Aarav) pauses the bet, and a pause applies to everyone.
  const thisWeek = weekStartOf({ start_date: gym.start, end_date: null }, today);
  const pausedDays: [Day, string][] = [
    [addDays(today, -17), "Diwali 🪔"],
    [addDays(today, -16), "Diwali 🪔"],
    [addDays(today, 4), "Group trip to Goa 🏖️"],
    [addDays(today, 5), "Group trip to Goa 🏖️"],
  ];
  for (const [day, reason] of pausedDays) await insertPause(gym.betId, day, reason, id.aarav);

  const gymCheckIns: Record<string, string> = {};
  for (const day of daysBetween(gym.start, addDays(today, -1))) {
    if (pausedDays.some(([d]) => d === day)) continue;
    for (const who of Object.keys(gymPlan) as Who[]) {
      if (who === "zoya" && day < addDays(gym.start, 2)) continue;
      // Kabir has a rough patch in the most recent finished week.
      const p = who === "kabir" && day >= addDays(thisWeek, -7) ? 0.35 : gymPlan[who];
      if (rand() < p) gymCheckIns[`${who}:${day}`] = await checkIn(gym.betId, who, day, pick(gymNotes) || null, true);
    }
  }
  await checkIn(gym.betId, "aarav", today, "6 AM session, done before work ☀️", true, 1);

  gymCheckIns[`meera:${today}`] = await checkIn(gym.betId, "meera", today, "10k steps + core", true, 3);
  await setVote(gymCheckIns[`meera:${today}`], id.zoya, "approve");

  // Peer review: a fake-looking Kabir check-in gets rejected, a recent one is disputed, the rest collect approvals.
  const kabirDays = Object.keys(gymCheckIns).filter((k) => k.startsWith("kabir:")).map((k) => k.split(":")[1]).sort();
  const oldKabir = kabirDays.filter((d) => d < addDays(thisWeek, -7)).at(-1);
  const recentKabir = kabirDays.filter((d) => d >= thisWeek && d < today).at(-1);
  if (oldKabir) {
    await setVote(gymCheckIns[`kabir:${oldKabir}`], id.aarav, "reject");
    await setVote(gymCheckIns[`kabir:${oldKabir}`], id.meera, "reject");
  }
  if (recentKabir) await setVote(gymCheckIns[`kabir:${recentKabir}`], id.meera, "reject");
  for (const [key, ciId] of Object.entries(gymCheckIns)) {
    const [who, day] = key.split(":") as [Who, Day];
    if (day === today || (who === "kabir" && (day === oldKabir || day === recentKabir))) continue;
    await review(gym.betId, ciId, who, day, (["aarav", "meera", "kabir", "zoya"] as Who[]).filter((v) => v !== "zoya" || day >= addDays(gym.start, 2)));
  }

  // ---------- bet 2: no sugar ----------
  const sugar = await buildBet({
    name: "No sugar challenge 🍬",
    goal: "No added sugar, sweets or soft drinks. A photo of a meal is enough.",
    admin: "meera",
    members: [
      { who: "meera" },
      { who: "aarav" },
      { who: "kabir" },
    ],
    daysBack: 7 * 3 + 5, // today is day 6 of week 4
    threshold: 80,
    penalty: 50,
    requireProof: false,
    allowScreenshots: true,
    rules: ["No sweets, desserts or soft drinks.", "Fruit is fine. Fruit juice isn't."],
  });
  const sugarNotes = ["Dal, rice and salad", "Black coffee only ☕", "Said no to cake at the office 😤", "Fruit instead of dessert", "Poha for breakfast"];
  const sugarPlan = { meera: 0.9, aarav: 0.8, kabir: 0.72 } as Partial<Record<Who, number>>;
  for (const day of daysBetween(sugar.start, addDays(today, -1))) {
    for (const [who, p] of Object.entries(sugarPlan) as [Who, number][]) {
      if (rand() < p) await review(sugar.betId, await checkIn(sugar.betId, who, day, pick(sugarNotes), rand() < 0.5), who, day, ["meera", "aarav", "kabir"]);
    }
  }
  await checkIn(sugar.betId, "meera", today, "Homemade lunch, zero sugar", true, 6);

  // ---------- let the jobs score the past weeks (which fills the pools) ----------
  for (const betId of [gym.betId, sugar.betId]) await runJobsForBet(betId);

  // The jobs just ran "now"; move their timestamps to when they would really have happened (right after each week ended).
  const at = (day: Day, hhmm: string) => `${day}T${hhmm}:00.000Z`;
  for (const betId of [gym.betId, sugar.betId]) {
    await run("UPDATE week_finalizations SET finalized_at = date(week_end, '+1 day') || 'T00:40:00.000Z' WHERE bet_id = ?", betId);
  }
  const betsById = new Map([[gym.betId, (await getBet(gym.betId))!], [sugar.betId, (await getBet(sugar.betId))!]]);
  for (const n of await all<{ id: string; bet_id: string; dedupe_key: string }>(
    "SELECT id, bet_id, dedupe_key FROM notifications WHERE bet_id IN (?, ?) AND dedupe_key IS NOT NULL",
    gym.betId, sugar.betId,
  )) {
    const key = n.dedupe_key;
    let when: string | null = null;
    if (key.startsWith("week:")) when = at(addDays(key.slice(-10), 7), "00:40");
    if (when) await run("UPDATE notifications SET created_at = ? WHERE id = ?", when, n.id);
  }

  // A little of today's social activity.
  const gymLink = `/bets/${gym.betId}`;
  const social = [
    { to: ["aarav", "kabir", "zoya"], type: "check_in", title: "Meera Iyer checked in", body: 'Gym every day 💪: "10k steps + core"' },
    { to: ["meera", "kabir", "zoya"], type: "check_in", title: "Aarav Mehta checked in", body: 'Gym every day 💪: "6 AM session, done before work ☀️"' },
    { to: ["meera", "kabir", "zoya"], type: "pause", title: "Gym every day 💪 is paused: " + formatRange(addDays(today, 4), addDays(today, 5)), body: "Aarav Mehta paused the bet for everyone: Group trip to Goa 🏖️. Nobody needs to check in, and those days don't count." },
  ] as const;
  for (const s of social) {
    await notify({ userIds: s.to.map((w) => id[w]), betId: gym.betId, type: s.type, title: s.title, body: s.body, link: gymLink });
  }
  if (recentKabir) {
    await notify({ userIds: [id.kabir], betId: gym.betId, type: "dispute", title: "Meera Iyer disputed your check-in", body: "Gym every day 💪. If enough members agree, it won't count.", link: gymLink });
  }

  // The gym group already settled once (everything but the last two scored weeks), so the pool page shows history,
  // and in the sugar bet Meera has asked to settle, so it shows a request waiting for the others.
  const gymWeeks = (await all<{ week_start: Day }>("SELECT week_start FROM week_finalizations WHERE bet_id = ? ORDER BY week_start", gym.betId)).map((w) => w.week_start);
  if (gymWeeks.length > 2) {
    const upTo = gymWeeks.at(-3)!;
    const [{ total }] = await all<{ total: number }>("SELECT COALESCE(SUM(penalty), 0) AS total FROM week_results WHERE bet_id = ? AND week_start <= ?", gym.betId, upTo);
    const settlementId = newId();
    await run(
      "INSERT INTO pool_settlements (id, bet_id, total, first_week, last_week, settled_at) VALUES (?, ?, ?, ?, ?, ?)",
      settlementId, gym.betId, total, gymWeeks[0], upTo, at(addDays(upTo, 8), "14:30"),
    );
    await run("UPDATE week_results SET settlement_id = ? WHERE bet_id = ? AND week_start <= ?", settlementId, gym.betId, upTo);
  }
  const [{ sugarPool }] = await all<{ sugarPool: number }>("SELECT COALESCE(SUM(penalty), 0) AS sugarPool FROM week_results WHERE bet_id = ?", sugar.betId);
  if (sugarPool > 0) {
    await run("INSERT INTO settle_approvals (bet_id, user_id, created_at) VALUES (?, ?, ?)", sugar.betId, id.meera, new Date(now().getTime() - 3_600_000).toISOString());
  }

  // Anything from before this week has already been read.
  await run(
    `UPDATE notifications SET read_at = created_at WHERE user_id IN (${Object.values(id).map(() => "?").join(",")}) AND created_at < ?`,
    ...Object.values(id),
    at(thisWeek, "00:00"),
  );

  const stats = await all<{ n: number; t: string }>(
    `SELECT COUNT(*) AS n, 'check-ins' AS t FROM check_ins WHERE bet_id IN (?, ?)
     UNION ALL SELECT COUNT(*), 'finalized weeks' FROM week_finalizations WHERE bet_id IN (?, ?)
     UNION ALL SELECT COUNT(*), 'pool settlements' FROM pool_settlements WHERE bet_id IN (?, ?)
     UNION ALL SELECT COUNT(*), 'notifications' FROM notifications WHERE bet_id IN (?, ?)`,
    gym.betId, sugar.betId, gym.betId, sugar.betId, gym.betId, sugar.betId, gym.betId, sugar.betId,
  );
  console.log(`Seeded demo data (timezone ${tz}, today ${today}).`);
  for (const s of stats) console.log(`  ${s.n} ${s.t}`);
  console.log(`  bets: "${betsById.get(gym.betId)!.name}" (code ${betsById.get(gym.betId)!.invite_code}), "${betsById.get(sugar.betId)!.name}"`);
  console.log("Log in as aarav@demo.test, meera@demo.test, kabir@demo.test or zoya@demo.test, password demo1234.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
