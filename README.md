# Grindpot

Friends make a daily bet ("gym every day", "no sugar", "up by 5:30"), post proof every day, and get ranked every week. Anyone who finishes a week below the pass mark pays a penalty into the pool. The pool keeps a running tally of who paid in, and the group settles it whenever every member approves.

The home page lists only the bets you're in (ones you created or joined). Proof is a live photo taken in the app, and a check-in turns green ("Completed") once every other member approves it.

The money is play money for now. The app tracks it but doesn't move it.

## Quick start

Requires **Node 20.9+**. Locally the data lives in a SQLite file (`data/grindpot.db`), so there's no database to install; in production it's [Turso](https://turso.tech) (hosted SQLite, same SQL). The in-app camera needs a secure page: `localhost` or `https`. On a phone over plain `http://<your-ip>` the browser blocks it.

```bash
npm install
npm run seed     # optional: demo friends with 6 weeks of history
npm run dev      # http://localhost:3000
```

Demo logins (after `npm run seed`): `aarav@demo.test`, `meera@demo.test`, `kabir@demo.test`, `zoya@demo.test`, password `demo1234`.
The seed only touches `@demo.test` accounts, so you can re-run it any time.

```bash
npm test          # domain rules: scoring, periods
npm run typecheck
npm run build && npm start
```

## The rules

| Thing | Rule |
|---|---|
| **Day** | Midnight to midnight in the bet's timezone. You can post one check-in per day, for today only. |
| **Check-in** | A photo taken **live with the in-app camera** (no gallery picker), plus a note. The bet name, date and time are stamped onto the photo using the server's clock. A bet can also allow **screenshot uploads** (for step counters and the like). You can undo today's check-in and post again. |
| **Duplicate photos** | The browser sends a 256-bit fingerprint of each picture. A new proof that matches one of your earlier proofs (in any bet) or anyone's proof in the same bet is refused. Fingerprints are kept after photos are deleted. |
| **Inspector** | Optional, one per bet. The creator asks a member (who accepts or declines) or takes the role. From the day they accept, the inspector **alone approves or rejects check-ins** and **owns the bet**: rules, pauses, settings and deleting it move to them, and the creator becomes a normal member. When accepting they choose whether to **take part**: if they do, they're scored like everyone else and their own proof is reviewed by the other members; if not, they're not scored, never pay, get no reminders and have nothing to post (days they had already played still count). It's permanent once accepted. |
| **Approval** | Without an inspector, each check-in shows **Awaiting approval** until *every* other member (who had joined by that day) approves it, then turns green: **Completed**. With one, the inspector's single approve or reject decides it. An awaiting check-in still counts, so one friend who never reviews can't make you pay. If the week is scored with approvals missing and no rejection, it shows as **Counted**. |
| **Disputes** | Proof is **rejected** (it counts as a miss) when at least half of the other members dispute it and disputes outnumber approvals. Voting closes when the week is scored. |
| **Photo retention** | Proof photos are deleted from storage (Cloudinary or disk) once the check-in day is **3 or more days old** (a Monday photo is gone on Thursday), so review photos within 3 days. The check-in, its votes and its fingerprint stay; the feed shows "Photo deleted after 3 days". |
| **House rules** | Free-text rules the owner writes ("the photo must show the gym clock"). Only the owner (the inspector, or the creator if there's none) can add or remove them, at creation or later in Settings, and members are notified of every change. They're shown on the Today tab. |
| **Pause** | Only the owner (the inspector, or the creator if there's none) can pause the bet, for one day or a run of up to 31 days, today or later. A pause applies to **everyone**: nobody needs to check in, and the day counts for no one. Members can't pause. |
| **Week** | 7-day blocks counted from the bet's start date. A bet that starts on a Wednesday has Wednesday-to-Tuesday weeks. The last week is cut short at the end date, if there is one. |
| **Weekly score** | Score = done days ÷ active days. Active days exclude paused days and days before you joined. The comparison is exact, so 69.9% doesn't pass a 70% mark. A week with no active days is *exempt*. |
| **Penalty** | When a week ends, it's scored automatically and everyone below the pass mark has the bet's penalty added to the pool. |
| **Pool** | Starts at 0 and grows each time a week is scored. The Pool tab shows the total, how much each member has put in, and the week-by-week ledger since the last settlement. |
| **Ranking** | Weekly results rank by score, then done days. Ties share a rank (1, 2, 2, 4). The Leaderboard tab charts every member's weekly score (or rank) with one point per week. |
| **Streak race** | The top of the Leaderboard tab shows everyone's avatar racing along a track as far as their current streak (check-ins in a row; paused days don't break it). Same streak, same place and lane. |
| **Settling** | Any member taps Settle. When **every** member has approved, the pool goes back to 0 and the amounts are saved in Settle history. If a new week adds money while a settle is waiting, the approvals reset. Members can take back their approval until the last one approves. |

Only the owner (the inspector, or the creator if there's none) can change the bet settings mid-bet. Changes apply to weeks that haven't been scored yet, and each scored week keeps the pass mark and penalty it was scored with.

## Notifications

Every event goes to the in-app inbox (the bell polls every 30 s). On days you haven't checked in by the bet's reminder hour you also get **one email** listing every bet still waiting (turn it off in your profile). There's no SMS: no provider is free for real use (a Twilio trial only texts verified numbers, and Indian bulk SMS needs DLT registration and per-message fees).

| Event | In-app | Email |
|---|---|---|
| Friend checked in or joined, bet paused or un-paused, house rule added or removed, payment marked paid | ✓ | |
| Someone disputed your proof | ✓ | |
| Your proof was rejected | ✓ | |
| Daily reminder at the bet's reminder hour, if you haven't checked in (not on paused days) | ✓ | ✓ one email a day for all your bets |
| Your check-in was completed (everyone approved) | ✓ | |
| Weekly results (rank, score, how much the pool grew) | ✓ | |
| Settle requested / pool settled | ✓ | |

Email uses any SMTP server (`SMTP_URL`); Gmail with an app password (about 500/day) or Brevo (300/day free) cost nothing and don't need your own domain. Without `SMTP_URL`, emails are logged to the console and to the dev outbox at `/dev/outbox`. Each notification and email has a dedupe key, so nobody gets the same reminder or result twice.

## How time-based work runs

`src/server/jobs.ts` does idempotent jobs: finalize finished weeks (which fills the pool), send due reminders (in-app and email), and delete proof photos that are 3 or more days old. They run:

- on every bet page load (catch-up, so the app works even with no scheduler),
- every 60 s from an in-process scheduler started in `src/instrumentation.ts` (local/long-running servers only; it's off on Vercel),
- from `GET /api/cron` with `Authorization: Bearer $CRON_SECRET`, for serverless hosts.

Primary keys make double runs harmless. To try time travel, set `FAKE_NOW=2026-12-07T09:00:00Z` before `npm run dev`.

Schema upgrades run automatically on first use (version kept in the `meta` table, see `db.ts`). Version 1 moved weeks from Monday–Sunday to start-date weeks, so it clears scored weeks and settlements and lets the jobs score the history again from the check-ins. Version 4 replaced the automatic monthly payout with settling by approval. Version 5 added the inspector (`bets.inspector_*`, `memberships.active_until`).

## Architecture

```
src/
  domain/      Pure rules, no I/O, unit tested
    dates.ts         calendar math on YYYY-MM-DD strings, timezone helpers
    scoring.ts       day status, weekly score, pass/fail, ranking, streaks, review verdict
    roles.ts         owner, inspector, who reviews a check-in, whose days count
    periods.ts       7-day weeks from the start date and when they close
    fingerprint.ts   duplicate-photo detection (difference hash + Hamming distance)
  server/      Data and services (server only)
    db.ts            libSQL client (local file or Turso), schema, migrations, transactions
    repo.ts          SQL queries
    timeline.ts      loads a member's days from the DB and scores them
    jobs.ts          week finalization, reminders, photo expiry
    pool.ts          current pool, per-member shares, settle approvals and history
    notify.ts        in-app notification service
    email.ts         SMTP (nodemailer) / console provider, daily reminder email
    storage.ts       images on Cloudinary or disk (type sniffed from bytes; proofs served only to members)
    google.ts        "Continue with Google" (OAuth 2.0 + PKCE)
    auth.ts          email + password (scrypt), cookie sessions
  actions/     Next.js server actions (every one checks membership; settings, rules, pauses and deleting are owner-only)
  app/         Pages: dashboard, bet tabs (Today, Calendar & pauses, Leaderboard, Pool, Settings), join, notifications, profile
  components/  Clay UI kit, live camera check-in form (stamp + fingerprint), weekly board, streak race, leaderboard chart (SVG)
scripts/seed.ts  demo data
```

**Data model:** `users` (avatar, Google id, email reminders), `sessions`, `bets` (`created_by` is the only one who can change it; `allow_screenshots`), `bet_rules`, `memberships` (personal goal), `check_ins` (proof source, fingerprint, removal time), `check_in_votes`, `pauses` (bet-wide), `week_finalizations` and `week_results` (snapshots; `settlement_id` is empty while a penalty is still in the pool), `pool_settlements`, `settle_approvals`, `notifications`, `email_outbox`.

**Stack:** Next.js 16 (App Router, server actions), React 19, TypeScript, Tailwind 4 (light claymorphism theme, Nunito), SQLite through libSQL (a local file in development, Turso in production), Vitest. Runtime dependencies: `next`, `react`, `react-dom`, `@libsql/client` and `nodemailer`. Cloudinary and Google are called over their REST APIs, with no SDKs.

## Configuration

All optional. See `.env.example`.

| Variable | Purpose |
|---|---|
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Use a Turso database (production). Without them, a local file is used |
| `DATABASE_PATH` | Local SQLite file (default `./data/grindpot.db`) |
| `UPLOAD_DIR` | Images on disk when Cloudinary isn't set (default `./uploads`) |
| `CLOUDINARY_URL` | Store proof photos and avatars on Cloudinary: `cloudinary://<api_key>:<api_secret>@<cloud_name>` |
| `APP_URL` | Public URL of the app, used in email links and the Google redirect (default `http://localhost:3000`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" |
| `SMTP_URL`, `EMAIL_FROM` | Daily reminder emails, e.g. `smtps://you%40gmail.com:<app-password>@smtp.gmail.com:465` and `Grindpot <you@gmail.com>` |
| `CRON_SECRET` | Protects `/api/cron` (required for it in production) |
| `DISABLE_INTERNAL_SCHEDULER=1` | Turn off the 60 s in-process scheduler (it's already off on Vercel) |
| `FAKE_NOW` | Pin the server clock (testing) |
| `COOKIE_SECURE=0` | Allow login over plain HTTP in production mode (e.g. testing on a LAN) |

## Setting up the services

**Cloudinary (photos).** Create a free account. On the dashboard, copy the "API environment variable" (`cloudinary://…`) into `CLOUDINARY_URL` and restart. New proofs and avatars go to `grindpot/proofs/<bet>/…` and `grindpot/avatars/…` under random ids. The app fetches them server-side, so the browser never sees a Cloudinary URL and only bet members can view proofs. Photos are deleted from Cloudinary (with a CDN cache purge) 3 days after the check-in day. Images saved on disk before you switched keep working.

**Google sign-in.**
1. In Google Cloud Console, go to APIs & Services, then the OAuth consent screen, and create one (External; add yourself as a test user while it's in testing).
2. Go to Credentials and create an OAuth client ID of type "Web application".
3. Add the authorised redirect URI `<APP_URL>/auth/google/callback`, e.g. `http://localhost:3000/auth/google/callback`.
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `APP_URL`, then restart.

The first Google sign-in links to an existing account with the same verified email, or creates a new one, using the Google photo as the avatar until you upload your own.

**Email.** Gmail: turn on 2-step verification, create an app password, then set `SMTP_URL=smtps://you%40gmail.com:<app-password>@smtp.gmail.com:465` and `EMAIL_FROM="Grindpot <you@gmail.com>"`. Brevo: verify a sender, create an SMTP key, then set `SMTP_URL=smtp://<login>:<smtp-key>@smtp-relay.brevo.com:587`. Use "Send me a test email" on your profile to check it.

## Deploying (Vercel + Turso)

Vercel keeps no files between requests, so production uses Turso for the database and Cloudinary for images.

1. **Turso.** Easiest: in Vercel, add the **Turso Cloud** integration and connect it to the project with the **Custom Prefix `TURSO`** (Production and Preview; no database branches). It creates the database and its variables for you. Or create a database yourself at turso.tech (Mumbai, `aws-ap-south-1`), copy its URL (`libsql://…`) and a token, and add them as variables below. The tables are created on the first request; there's nothing to import. To bring your local data along instead, the Turso CLI can create the database from `data/grindpot.db`.
2. **Vercel.** Import the GitHub repo. Framework: Next.js (detected); no root directory setting needed.
3. **Environment variables** (Project → Settings → Environment Variables):
   - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` (skip these if the Turso integration added them; `TURSO_URL`/`TURSO_TOKEN` also work)
   - `CLOUDINARY_URL`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `APP_URL` = your Vercel URL, e.g. `https://grindpot.vercel.app`
   - `CRON_SECRET` = any long random string (protects `/api/cron`)
   - later: `SMTP_URL`, `EMAIL_FROM`
4. **Google.** Add `<APP_URL>/auth/google/callback` as an authorised redirect URI on the OAuth client, and publish the consent screen (or add your friends as test users).
5. **Scheduled jobs.** `vercel.json` asks Vercel to call `/api/cron` once a day around 15:00 UTC (8:30 PM IST), the most Vercel's free plan allows; Vercel sends the `CRON_SECRET` automatically. Week scoring also runs whenever someone opens the app. For reminder emails at each bet's exact hour, add a free job at cron-job.org that calls `GET <APP_URL>/api/cron` every 15 minutes with the header `Authorization: Bearer <CRON_SECRET>`.

Uploads are compressed in the browser (well under Vercel's 4.5 MB request limit).

**Other hosts.** Any Node host works too: run `npm run build && npm start`. Without Turso settings, it keeps the SQLite file in `data/` (put that on a persistent disk) and runs the scheduler in-process.

## Roadmap

**Next up**
- Web push / installable PWA, so phone notifications work without email
- Real payments: UPI deep links (`upi://pay?...`) prefilled from each member's share of the pool, then Razorpay/Stripe escrow for the pool
- Leave a bet, remove a member, hand the bet over to another member, regenerate the invite code
- Email verification and password reset
- Grace period for yesterday's check-in (e.g. until 6 AM)

**Later**
- Per-member goals with different schedules (e.g. gym Mon/Wed/Fri only)
- Custom payout rules: winner-takes-all, proportional to score, donate the pool to charity
- Streak bonuses and badges; head-to-head side bets between two members
- Comments and reactions on proof; EXIF/timestamp checks on uploaded photos
