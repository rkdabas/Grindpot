import type { Day } from "@/domain/dates";
import type { ReviewStatus } from "@/domain/scoring";

export interface User {
  id: string;
  name: string;
  email: string;
  avatar_path: string | null;
  avatar_url: string | null;
  google_sub: string | null;
  email_reminders: number;
  created_at: string;
}

export interface Bet {
  id: string;
  name: string;
  goal: string;
  created_by: string;
  start_date: Day;
  end_date: Day | null;
  timezone: string;
  threshold_pct: number;
  penalty_amount: number;
  currency: string;
  require_proof: number;
  allow_screenshots: number;
  reminder_hour: number;
  invite_code: string;
  created_at: string;
  /** The inspector: reviews every check-in and owns the bet (rules, pauses, settings). Null = members review each other. */
  inspector_id: string | null;
  /** The day they became inspector. Check-ins from that day on are reviewed by them alone. */
  inspector_since: Day | null;
  /** Asked to be inspector by the owner, not answered yet. */
  inspector_nominee: string | null;
}

export interface Member {
  user_id: string;
  name: string;
  email: string;
  email_reminders: number;
  avatar_path: string | null;
  avatar_url: string | null;
  role: "admin" | "member";
  goal: string | null;
  joined_on: Day;
  /** Last day their days count, or null while they're playing. Set for an inspector who doesn't take part. */
  active_until: Day | null;
}

export interface CheckIn {
  id: string;
  bet_id: string;
  user_id: string;
  day: Day;
  note: string | null;
  proof_path: string | null;
  proof_mime: string | null;
  proof_source: "camera" | "screenshot" | null;
  proof_hash: string | null;
  proof_removed_at: string | null;
  created_at: string;
}

export interface CheckInView extends CheckIn {
  user_name: string;
  approves: number;
  rejects: number;
  /** Members who can review this check-in: everyone else who had joined by that day. */
  reviewers: string[];
  approver_ids: string[];
  rejecter_ids: string[];
  review: ReviewStatus;
  rejected: boolean;
  my_vote: "approve" | "reject" | null;
}

export interface Rule {
  id: string;
  bet_id: string;
  text: string;
  created_at: string;
}

export interface Pause {
  id: string;
  bet_id: string;
  day: Day;
  reason: string | null;
  created_by: string;
  created_at: string;
}

export interface WeekResult {
  bet_id: string;
  week_start: Day;
  user_id: string;
  eligible_days: number;
  completed_days: number;
  score_pct: number | null;
  passed: number;
  penalty: number;
  rank: number | null;
}

export interface Notification {
  id: string;
  user_id: string;
  bet_id: string | null;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}
