"use client";

import { useEffect, useState } from "react";
import type { FormState } from "@/lib/forms";
import { formatHour } from "@/lib/format";
import { ActionForm, SubmitButton, TimezoneField } from "./forms";
import { cx } from "./ui";

const PRESETS = [
  { emoji: "🏋️", name: "Gym every day", goal: "Work out for 30+ minutes. Post a gym selfie or a watch screenshot." },
  { emoji: "⏰", name: "5 AM club", goal: "Be up by 5:30 AM. Post a screenshot of your lock screen time." },
  { emoji: "📚", name: "Read daily", goal: "Read at least 20 pages. Post a photo of the page you stopped at." },
  { emoji: "🥗", name: "No junk food", goal: "No junk food or sugary drinks. Post a photo of one of your meals." },
  { emoji: "🚶", name: "10k steps", goal: "Hit 10,000 steps. Post a screenshot of your step counter." },
  { emoji: "💻", name: "Code every day", goal: "Ship at least one commit or solve one problem. Post a screenshot." },
];

export interface BetFormDefaults {
  name: string;
  goal: string;
  start_date: string;
  end_date: string | null;
  threshold_pct: number;
  penalty_amount: number;
  currency: string;
  require_proof: boolean;
  allow_screenshots: boolean;
  reminder_hour: number;
}

export function BetForm({
  action,
  defaults,
  creating,
  minDate,
  submitLabel,
  disabled,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  defaults: BetFormDefaults;
  creating: boolean;
  minDate: string;
  submitLabel: string;
  disabled?: boolean;
}) {
  const [name, setName] = useState(defaults.name);
  const [goal, setGoal] = useState(defaults.goal);
  const [threshold, setThreshold] = useState(defaults.threshold_pct);
  const [start, setStart] = useState(defaults.start_date);
  // The server doesn't know the creator's timezone, so default the start date to *their* today.
  useEffect(() => {
    if (creating && !start) setStart(new Date().toLocaleDateString("en-CA"));
  }, [creating, start]);

  return (
    <ActionForm action={action} className="space-y-5">
      <fieldset disabled={disabled} className="space-y-5">
        {creating && (
          <div>
            <span className="label">Start from an idea</span>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => {
                    setName(p.name);
                    setGoal(p.goal);
                  }}
                  className={cx(
                    "rounded-full border px-3 py-1.5 text-sm transition hover:border-accent",
                    name === p.name && "border-accent bg-accent-soft text-accent",
                  )}
                >
                  <span aria-hidden>{p.emoji}</span> {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="name">Bet name</label>
            <input id="name" name="name" required maxLength={60} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gym every day" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="goal">Daily goal and what counts as proof</label>
            <textarea id="goal" name="goal" required maxLength={200} rows={2} className="input resize-none" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What does everyone have to do each day, and what should the photo show?" />
            <p className="hint">Each member can also add a personal goal later.</p>
          </div>
          {creating && (
            <div>
              <label className="label" htmlFor="start_date">Starts on</label>
              <input id="start_date" name="start_date" type="date" required min={minDate} value={start} onChange={(e) => setStart(e.target.value)} className="input" />
            </div>
          )}
          <div>
            <label className="label" htmlFor="end_date">Ends on <span className="font-normal text-muted">(optional)</span></label>
            <input id="end_date" name="end_date" type="date" min={minDate} defaultValue={defaults.end_date ?? ""} className="input" />
            <p className="hint">Leave empty to keep it running month after month.</p>
          </div>
        </div>

        <div className="clay-inset rounded-[24px] p-4 sm:p-5">
          <p className="mb-3 text-sm font-extrabold">The stakes</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="threshold_pct">
                Weekly pass mark: <span className="text-accent">{threshold}%</span> of active days
              </label>
              <input id="threshold_pct" name="threshold_pct" type="range" min={10} max={100} step={5} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
              <p className="hint">
                In a full 7-day week that means at least {Math.ceil((threshold * 7) / 100)} check-ins. Days you pause for everyone don&apos;t count.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="penalty_amount">Penalty per failed week</label>
              <div className="flex gap-2">
                <input name="currency" aria-label="Currency symbol" defaultValue={defaults.currency} maxLength={4} className="input w-16 text-center" />
                <input id="penalty_amount" name="penalty_amount" type="number" min={0} step={1} required defaultValue={defaults.penalty_amount} className="input" />
              </div>
              <p className="hint">Goes into the pool. It&apos;s play money for now, no real payments.</p>
            </div>
            <div>
              <span className="label">Scoring weeks</span>
              <p className="hint">Each week is 7 days from the start date and is scored as soon as its last day ends.</p>
            </div>
          </div>
        </div>

        {creating && (
          <div>
            <label className="label" htmlFor="rules">House rules <span className="font-normal text-muted">(optional)</span></label>
            <textarea
              id="rules"
              name="rules"
              rows={3}
              className="input resize-y"
              placeholder={"One rule per line, e.g.\nThe photo must show the gym clock\nAt least 30 minutes, warm-up doesn't count"}
            />
            <p className="hint">Only you can add or remove rules, now or later in Settings. Everyone gets notified when they change.</p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="reminder_hour">Daily reminder</label>
            <select id="reminder_hour" name="reminder_hour" defaultValue={defaults.reminder_hour} className="input">
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{formatHour(h)}</option>
              ))}
            </select>
            <p className="hint">Sent to anyone who hasn&apos;t checked in yet: in the app, plus one email a day.</p>
          </div>
          {creating && <TimezoneField />}
          <label className="flex items-start gap-3 sm:col-span-2">
            <input type="checkbox" name="require_proof" defaultChecked={defaults.require_proof} className="mt-1 h-4 w-4 accent-[var(--accent)]" />
            <span>
              <span className="block text-sm font-bold">Photo proof required</span>
              <span className="block text-xs text-muted">Photos are taken live with the in-app camera and stamped with the date and time. Everyone else approves each one.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 sm:col-span-2">
            <input type="checkbox" name="allow_screenshots" defaultChecked={defaults.allow_screenshots} className="mt-1 h-4 w-4 accent-[var(--accent)]" />
            <span>
              <span className="block text-sm font-bold">Also allow screenshot uploads</span>
              <span className="block text-xs text-muted">For goals proven with an app, like a step counter or Duolingo. Screenshots are stamped with the upload time and checked for reuse.</span>
            </span>
          </label>
        </div>

        {!disabled && <SubmitButton size="lg" pendingText="Saving…">{submitLabel}</SubmitButton>}
      </fieldset>
    </ActionForm>
  );
}
