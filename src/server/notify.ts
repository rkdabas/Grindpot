// Notification service: every event lands in the in-app inbox. (The daily reminder also goes out by email, see jobs.ts.)

import { nowIso } from "./clock";
import { all, get, run } from "./db";
import { newId } from "./ids";
import type { Notification } from "./types";

export type NotificationType =
  | "member_joined"
  | "check_in"
  | "dispute"
  | "rejected"
  | "approved"
  | "pause"
  | "rules_changed"
  | "bet_deleted"
  | "reminder"
  | "week_results"
  | "settle_requested"
  | "pool_settled"
  | "inspector_asked"
  | "inspector_answer"
  | "inspector_appointed";

export interface NotifyInput {
  userIds: string[];
  betId?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  link?: string | null;
  /** Same key + same user = sent at most once (e.g. one reminder per day). */
  dedupeKey?: string;
}

export async function notify(n: NotifyInput): Promise<void> {
  const ts = nowIso();
  for (const userId of new Set(n.userIds)) {
    await run(
      `INSERT OR IGNORE INTO notifications (id, user_id, bet_id, type, title, body, link, dedupe_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(), userId, n.betId ?? null, n.type, n.title, n.body, n.link ?? null, n.dedupeKey ?? null, ts,
    );
  }
}

export const listNotifications = (userId: string, limit = 100) =>
  all<Notification & { bet_name: string | null }>(
    `SELECT n.*, b.name AS bet_name FROM notifications n LEFT JOIN bets b ON b.id = n.bet_id
      WHERE n.user_id = ? ORDER BY n.created_at DESC, n.rowid DESC LIMIT ?`,
    userId,
    limit,
  );

export const unreadCount = async (userId: string) =>
  (await get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL", userId))!.n;

export const markRead = (userId: string, id: string) =>
  get<{ link: string | null }>(
    "UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ? RETURNING link",
    nowIso(), id, userId,
  );

export const markAllRead = (userId: string) =>
  run("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", nowIso(), userId);
