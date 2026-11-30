// Database access: SQLite through the libSQL client.
//  - Locally: a file (./data/grindpot.db, or DATABASE_PATH).
//  - In production (Vercel): Turso, hosted SQLite. Set TURSO_DATABASE_URL (libsql://…) and TURSO_AUTH_TOKEN.
// The same SQL runs on both. Tables are created and migrated on first use.

import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import { createClient, type Client, type InValue, type ResultSet, type Transaction } from "@libsql/client";

const SCHEMA = `
-- Schema version, so migrations run once (works the same on a local file and on Turso).
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, -- '' for accounts that only sign in with Google
  avatar_path   TEXT,          -- uploaded avatar (storage path)
  avatar_url    TEXT,          -- Google profile picture, used when there's no upload
  google_sub    TEXT,          -- Google account id
  email_reminders INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bets (
  id                   TEXT PRIMARY KEY,
  name                 TEXT NOT NULL,
  goal                 TEXT NOT NULL,
  created_by           TEXT NOT NULL REFERENCES users(id),
  start_date           TEXT NOT NULL,
  end_date             TEXT,
  timezone             TEXT NOT NULL,
  threshold_pct        INTEGER NOT NULL,
  penalty_amount       INTEGER NOT NULL,
  currency             TEXT NOT NULL,
  require_proof        INTEGER NOT NULL DEFAULT 1,
  allow_screenshots    INTEGER NOT NULL DEFAULT 0,
  reminder_hour        INTEGER NOT NULL DEFAULT 20,
  invite_code          TEXT NOT NULL UNIQUE,
  created_at           TEXT NOT NULL,
  inspector_id         TEXT REFERENCES users(id), -- the one inspector: reviews every check-in and owns the bet
  inspector_since      TEXT,                      -- the day they became inspector (check-ins from then on are theirs to review)
  inspector_nominee    TEXT REFERENCES users(id)  -- asked to be inspector, hasn't answered yet
);

-- House rules the bet's creator writes, e.g. "The photo must show the gym clock".
CREATE TABLE IF NOT EXISTS bet_rules (
  id         TEXT PRIMARY KEY,
  bet_id     TEXT NOT NULL REFERENCES bets(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bet_rules_by_bet ON bet_rules (bet_id);

CREATE TABLE IF NOT EXISTS memberships (
  bet_id    TEXT NOT NULL REFERENCES bets(id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role      TEXT NOT NULL DEFAULT 'member',
  goal      TEXT,
  joined_on TEXT NOT NULL,
  active_until TEXT, -- last day their days count; set when an inspector chooses not to take part (NULL = playing)
  PRIMARY KEY (bet_id, user_id)
);

CREATE TABLE IF NOT EXISTS check_ins (
  id         TEXT PRIMARY KEY,
  bet_id     TEXT NOT NULL REFERENCES bets(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  note       TEXT,
  proof_path TEXT,
  proof_mime TEXT,
  proof_source TEXT,       -- 'camera' (taken in the app) or 'screenshot'
  proof_hash TEXT,         -- perceptual fingerprint, kept after the photo is deleted to catch reuse
  proof_removed_at TEXT,   -- photos are deleted 3 days after the check-in day
  created_at TEXT NOT NULL,
  UNIQUE (bet_id, user_id, day)
);

CREATE TABLE IF NOT EXISTS check_in_votes (
  check_in_id TEXT NOT NULL REFERENCES check_ins(id) ON DELETE CASCADE,
  voter_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote        TEXT NOT NULL CHECK (vote IN ('approve', 'reject')),
  created_at  TEXT NOT NULL,
  PRIMARY KEY (check_in_id, voter_id)
);

-- A day the bet's creator paused for everyone. user_id is always NULL now
-- (it held personal pauses in schema version 0).
CREATE TABLE IF NOT EXISTS pauses (
  id         TEXT PRIMARY KEY,
  bet_id     TEXT NOT NULL REFERENCES bets(id) ON DELETE CASCADE,
  user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  reason     TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS pauses_unique ON pauses (bet_id, IFNULL(user_id, ''), day);

CREATE TABLE IF NOT EXISTS week_finalizations (
  bet_id         TEXT NOT NULL REFERENCES bets(id) ON DELETE CASCADE,
  week_start     TEXT NOT NULL,
  week_end       TEXT NOT NULL,
  threshold_pct  INTEGER NOT NULL,
  penalty_amount INTEGER NOT NULL,
  finalized_at   TEXT NOT NULL,
  PRIMARY KEY (bet_id, week_start)
);

CREATE TABLE IF NOT EXISTS week_results (
  bet_id         TEXT NOT NULL REFERENCES bets(id) ON DELETE CASCADE,
  week_start     TEXT NOT NULL,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  eligible_days  INTEGER NOT NULL,
  completed_days INTEGER NOT NULL,
  score_pct      INTEGER,
  passed         INTEGER NOT NULL,
  penalty        INTEGER NOT NULL,
  rank           INTEGER,
  settlement_id  TEXT,          -- NULL while the penalty is still in the pool; set when the group settles
  PRIMARY KEY (bet_id, week_start, user_id)
);

-- A settled pool: everyone approved, the pool went back to 0, and the amounts were kept here
-- (each member's share is the sum of their week_results.penalty with this settlement_id).
CREATE TABLE IF NOT EXISTS pool_settlements (
  id         TEXT PRIMARY KEY,
  bet_id     TEXT NOT NULL REFERENCES bets(id) ON DELETE CASCADE,
  total      INTEGER NOT NULL,
  first_week TEXT NOT NULL,
  last_week  TEXT NOT NULL,
  settled_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pool_settlements_by_bet ON pool_settlements (bet_id, settled_at DESC);

-- Members who tapped Settle for the current pool. When every member has, the pool settles.
CREATE TABLE IF NOT EXISTS settle_approvals (
  bet_id     TEXT NOT NULL REFERENCES bets(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (bet_id, user_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bet_id     TEXT REFERENCES bets(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  link       TEXT,
  dedupe_key TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS notifications_by_user ON notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS email_outbox (
  id         TEXT PRIMARY KEY,
  user_id    TEXT,
  to_email   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  provider   TEXT NOT NULL,
  status     TEXT NOT NULL,
  error      TEXT,
  dedupe_key TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, dedupe_key)
);

`;

type Conn = Pick<Client, "execute">;

async function columnNames(c: Conn, table: string): Promise<string[]> {
  return (await c.execute(`PRAGMA table_info(${table})`)).rows.map((r) => String(r.name));
}
async function addColumn(c: Conn, table: string, column: string, def: string) {
  if (!(await columnNames(c, table)).includes(column)) await c.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
}
async function tableExists(c: Conn, table: string): Promise<boolean> {
  return (await c.execute({ sql: "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", args: [table] })).rows.length > 0;
}
async function dropColumn(c: Conn, table: string, column: string) {
  if ((await columnNames(c, table)).includes(column)) await c.execute(`ALTER TABLE ${table} DROP COLUMN ${column}`);
}

/**
 * Upgrades for databases created by older versions. Each step must also be harmless on a fresh
 * database (the schema above is already current), because a new database runs them all once.
 */
const MIGRATIONS: ((c: Conn) => Promise<void>)[] = [
  // 1: weeks are 7-day blocks from the bet's start date (they were Monday-Sunday), pauses are bet-wide
  //    and set by the creator (members had their own pause quota), and bets have house rules.
  async (c) => {
    await dropColumn(c, "bets", "max_pauses_per_month");
    await c.execute("DELETE FROM pauses WHERE user_id IS NOT NULL");
    // Scored weeks and settlements used the old week boundaries. They are derived from check-ins,
    // so clear them and let the jobs score the history again.
    // (The monthly payout tables were dropped in migration 4, so they may not exist any more.)
    for (const t of ["transfers", "month_results", "month_settlements", "week_results", "week_finalizations"]) {
      if (await tableExists(c, t)) await c.execute(`DELETE FROM ${t}`);
    }
  },
  // 2: avatars, Google sign-in, email reminders, live-camera proof (fingerprints, screenshot option) and photo expiry.
  async (c) => {
    await addColumn(c, "users", "avatar_path", "TEXT");
    await addColumn(c, "users", "avatar_url", "TEXT");
    await addColumn(c, "users", "google_sub", "TEXT");
    await addColumn(c, "users", "email_reminders", "INTEGER NOT NULL DEFAULT 1");
    await addColumn(c, "bets", "allow_screenshots", "INTEGER NOT NULL DEFAULT 0");
    await addColumn(c, "check_ins", "proof_source", "TEXT");
    await addColumn(c, "check_ins", "proof_hash", "TEXT");
    await addColumn(c, "check_ins", "proof_removed_at", "TEXT");
    await c.execute("CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL");
    await c.execute("CREATE INDEX IF NOT EXISTS check_ins_by_user ON check_ins (user_id)");
  },
  // 3: SMS removed (no free provider for real use); the daily email reminder replaces it.
  async (c) => {
    await c.execute("DROP TABLE IF EXISTS sms_outbox");
    await dropColumn(c, "users", "phone");
    await dropColumn(c, "users", "sms_enabled");
  },
  // 4: no more automatic monthly payout. The pool keeps growing until every member approves settling it,
  //    then it goes back to 0 and the amounts are saved as a settlement.
  async (c) => {
    await addColumn(c, "week_results", "settlement_id", "TEXT");
    await c.execute("CREATE INDEX IF NOT EXISTS week_results_open ON week_results (bet_id, settlement_id)");
    for (const t of ["transfers", "month_results", "month_settlements"]) await c.execute(`DROP TABLE IF EXISTS ${t}`);
  },
  // 5: an optional inspector per bet, who reviews check-ins and owns the bet, and may sit out of the scoring.
  async (c) => {
    await addColumn(c, "bets", "inspector_id", "TEXT REFERENCES users(id)");
    await addColumn(c, "bets", "inspector_since", "TEXT");
    await addColumn(c, "bets", "inspector_nominee", "TEXT REFERENCES users(id)");
    await addColumn(c, "memberships", "active_until", "TEXT");
  },
];

async function init(client: Client, local: boolean) {
  if (local) await client.executeMultiple("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  // Fast path for cold starts: an up-to-date database needs one small query, not the whole schema.
  try {
    const current = (await client.execute("SELECT value FROM meta WHERE key = 'schema_version'")).rows[0];
    if (current && Number(current.value) === MIGRATIONS.length) return;
  } catch {
    // No meta table yet: a brand-new or pre-meta database. Fall through and set it up.
  }
  await client.executeMultiple(SCHEMA);
  const row = (await client.execute("SELECT value FROM meta WHERE key = 'schema_version'")).rows[0];
  let version = row ? Number(row.value) : 0;
  if (!row && local) {
    // Local databases from before the meta table kept their version in PRAGMA user_version.
    version = Number((await client.execute("PRAGMA user_version")).rows[0]?.user_version ?? 0);
  }
  for (; version < MIGRATIONS.length; version++) {
    const t = await client.transaction("write");
    try {
      await MIGRATIONS[version](t);
      await t.execute({ sql: SET_VERSION, args: [String(version + 1)] });
      await t.commit();
    } catch (err) {
      await t.rollback().catch(() => {});
      throw err;
    } finally {
      t.close();
    }
  }
  if (!row) await client.execute({ sql: SET_VERSION, args: [String(version)] });
}

const SET_VERSION = "INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value";

declare global {
  // Survives hot reloads in dev so we keep a single client.
  var __grindpotDb: { client: Client; ready: Promise<void> } | undefined;
}

function connect() {
  if (!globalThis.__grindpotDb) {
    // The Vercel ↔ Turso integration names variables after its "Custom Prefix" (use TURSO), so accept both spellings.
    const remote = process.env.TURSO_DATABASE_URL ?? process.env.TURSO_URL;
    const authToken = process.env.TURSO_AUTH_TOKEN ?? process.env.TURSO_TOKEN;
    if (!remote && process.env.VERCEL) {
      throw new Error("Database isn't connected: set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (or connect the Turso integration with the prefix TURSO).");
    }
    let url = remote;
    if (!url) {
      const file = process.env.DATABASE_PATH ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "grindpot.db");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      url = `file:${file}`;
    }
    const client = createClient({ url, authToken });
    const ready = init(client, !remote).catch((err) => {
      globalThis.__grindpotDb = undefined; // let the next request try again
      throw err;
    });
    globalThis.__grindpotDb = { client, ready };
  }
  return globalThis.__grindpotDb;
}

type Param = InValue;

// The transaction the current async call chain is running in, if any.
const current = new AsyncLocalStorage<Transaction>();

const isBusy = (err: unknown) => /SQLITE_BUSY|database is locked/i.test(String((err as { code?: string })?.code ?? err));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries briefly when a local database file is locked by another write. */
async function withBusyRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (!isBusy(err) || attempt >= 40) throw err;
      await sleep(25 + attempt * 10);
    }
  }
}

async function execute(sql: string, args: Param[]): Promise<ResultSet> {
  const t = current.getStore();
  if (t) return t.execute({ sql, args });
  const { client, ready } = connect();
  await ready;
  return withBusyRetry(() => client.execute({ sql, args }));
}

/** Rows as plain objects keyed by column name. */
const plain = (rs: ResultSet) => rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])));

export async function all<T>(sql: string, ...params: Param[]): Promise<T[]> {
  return plain(await execute(sql, params)) as T[];
}

export async function get<T>(sql: string, ...params: Param[]): Promise<T | undefined> {
  return (await all<T>(sql, ...params))[0];
}

export async function run(sql: string, ...params: Param[]): Promise<{ changes: number }> {
  return { changes: (await execute(sql, params)).rowsAffected };
}

/** Runs `fn` in a write transaction. Queries made inside it (even in other functions) join it, and so do nested calls. */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (current.getStore()) return fn();
  const { client, ready } = connect();
  await ready;
  const t = await withBusyRetry(() => client.transaction("write"));
  try {
    const result = await current.run(t, fn);
    await t.commit();
    return result;
  } catch (err) {
    await t.rollback().catch(() => {});
    throw err;
  } finally {
    t.close();
  }
}
