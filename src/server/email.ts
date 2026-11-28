// Email channel, used for the daily "you haven't checked in" reminder.
//
// Any SMTP server works. Free options that don't need your own domain:
//   Gmail with an app password (about 500 emails/day):  SMTP_URL=smtps://you%40gmail.com:<app-password>@smtp.gmail.com:465
//   Brevo (300/day free):                                SMTP_URL=smtp://<login>:<smtp-key>@smtp-relay.brevo.com:587
// Without SMTP settings, emails are logged to the console and the dev outbox (/dev/outbox).

import nodemailer, { type Transporter } from "nodemailer";
import { nowIso } from "./clock";
import { all, run } from "./db";
import { newId } from "./ids";

export const emailProvider = () => (process.env.SMTP_URL ? "smtp" : "console");

/** Absolute base URL for links in emails and the Google sign-in redirect. */
export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");

let transport: Transporter | null = null;
const getTransport = () => (transport ??= nodemailer.createTransport(process.env.SMTP_URL!));

export interface EmailInput {
  userId: string | null;
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Same key + same user = sent at most once. */
  dedupeKey?: string;
}

/** Reserved domains that never receive mail (RFC 2606/6761), like the demo accounts' @demo.test. */
const UNDELIVERABLE = /@([^@]+\.)?(test|example|invalid|localhost)$|@example\.(com|net|org)$/i;

/** Sends (or logs) an email. Returns false when it was skipped as a duplicate. */
export async function sendEmail(e: EmailInput): Promise<boolean> {
  const id = newId();
  const provider = emailProvider();
  // Claim the slot first, so two job runs at the same moment can't both send.
  const claimed = await run(
    `INSERT OR IGNORE INTO email_outbox (id, user_id, to_email, subject, body, provider, status, dedupe_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'sending', ?, ?)`,
    id, e.userId, e.to, e.subject, e.text, provider, e.dedupeKey ?? null, nowIso(),
  );
  if (claimed.changes === 0) return false;

  let status = "logged";
  let error: string | null = null;
  if (provider === "smtp" && UNDELIVERABLE.test(e.to)) {
    // Demo accounts (…@demo.test) and other reserved domains can't receive mail; bouncing hurts the sender's reputation.
    status = "skipped";
  } else if (provider === "smtp") {
    try {
      await getTransport().sendMail({ from: process.env.EMAIL_FROM ?? "Grindpot <no-reply@localhost>", to: e.to, subject: e.subject, text: e.text, html: e.html });
      status = "sent";
    } catch (err) {
      status = "failed";
      error = String(err).slice(0, 500);
    }
  } else if (process.env.EMAIL_LOG !== "0") {
    console.log(`[email:dev] to ${e.to}: ${e.subject}`);
  }
  await run("UPDATE email_outbox SET status = ?, error = ? WHERE id = ?", status, error, id);
  return true;
}

export const listEmailOutbox = (limit = 100) =>
  all<{ id: string; to_email: string; subject: string; body: string; provider: string; status: string; error: string | null; created_at: string; name: string | null }>(
    `SELECT o.*, u.name FROM email_outbox o LEFT JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT ?`,
    limit,
  );

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A small, inline-styled email with a heading, paragraphs and buttons. */
export function emailHtml(opts: { heading: string; paragraphs: string[]; buttons: { label: string; href: string }[]; footer: string }) {
  const buttons = opts.buttons
    .map(
      (b) =>
        `<a href="${escape(b.href)}" style="display:inline-block;margin:6px 8px 6px 0;padding:12px 18px;border-radius:16px;background:#7c6cf2;color:#ffffff;text-decoration:none;font-weight:700">${escape(b.label)}</a>`,
    )
    .join("");
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f1fb;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#2d2a3e">
<div style="max-width:520px;margin:0 auto;background:#fffdfc;border-radius:28px;padding:28px;box-shadow:0 10px 30px rgba(124,108,242,0.15)">
<h1 style="margin:0 0 12px;font-size:22px">${escape(opts.heading)}</h1>
${opts.paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.5">${escape(p)}</p>`).join("")}
<div style="margin:16px 0">${buttons}</div>
<p style="margin:16px 0 0;font-size:12px;color:#6f6a85">${escape(opts.footer)}</p>
</div></body></html>`;
}
