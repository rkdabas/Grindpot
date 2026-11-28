import Link from "next/link";
import type { ReactNode } from "react";
import type { DayStatus } from "@/domain/scoring";
import { initials } from "@/lib/format";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger" | "ok";
type Size = "sm" | "md" | "lg";

export function btn(variant: Variant = "primary", size: Size = "md", extra = "") {
  return cx(
    "inline-flex items-center justify-center gap-2 font-bold transition duration-150 active:translate-y-px active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/25 whitespace-nowrap",
    size === "sm" && "h-9 rounded-xl px-3.5 text-sm",
    size === "md" && "h-11 rounded-2xl px-5 text-[15px]",
    size === "lg" && "h-13 rounded-[20px] px-6 text-base",
    variant === "primary" && "candy bg-gradient-to-br from-[#9787ff] to-[#6c5ce7] text-white hover:brightness-105",
    variant === "secondary" && "clay-sm text-fg hover:brightness-[1.02]",
    variant === "ghost" && "text-muted hover:bg-accent-soft/60 hover:text-fg",
    variant === "danger" && "candy bg-gradient-to-br from-[#ffd9e0] to-[#ffc2ce] text-bad",
    variant === "ok" && "candy bg-gradient-to-br from-[#d7f7e6] to-[#b5edcf] text-ok",
    extra,
  );
}

export function Card({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("clay scroll-mt-24 p-5 sm:p-6", className)}>
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[17px] font-extrabold tracking-tight">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

type Tone = "neutral" | "accent" | "ok" | "bad" | "warn" | "pause";

const TONE_BG: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent",
  ok: "bg-ok-soft text-ok",
  bad: "bg-bad-soft text-bad",
  warn: "bg-warn-soft text-warn",
  pause: "bg-pause-soft text-pause",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap shadow-[inset_1px_1px_2px_rgba(255,255,255,0.9),inset_-1px_-1px_3px_rgba(104,86,200,0.08)]",
        TONE_BG[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const AVATAR_COLORS = [
  ["#a99bff", "#7c6cf2"],
  ["#ff9fb3", "#ee6b85"],
  ["#7fdcaa", "#34b874"],
  ["#ffd08a", "#f4ae3d"],
  ["#8fd0ff", "#4aa3e8"],
  ["#f3a6ff", "#c86ee0"],
  ["#86e3d6", "#33b8a5"],
  ["#ffb98a", "#f08a4b"],
];

/** A round avatar: the uploaded photo (or Google picture) when there is one, otherwise coloured initials. */
export function Avatar({ name, id, size = 32, src, ring }: { name: string; id: string; size?: number; src?: string | null; ring?: string }) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [from, to] = AVATAR_COLORS[h % AVATAR_COLORS.length];
  const style = { width: size, height: size, ...(ring ? { boxShadow: `0 0 0 3px ${ring}, 0 6px 12px -6px rgba(104,86,200,0.45)` } : {}) };
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        aria-hidden
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className="candy inline-block max-w-none shrink-0 rounded-full bg-surface-2 object-cover"
        style={style}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="candy inline-flex shrink-0 items-center justify-center rounded-full font-extrabold text-white"
      style={{ ...style, fontSize: size * 0.38, background: `linear-gradient(145deg, ${from}, ${to})` }}
    >
      {initials(name)}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="clay-inset rounded-2xl px-3.5 py-3">
      <div className="text-xs font-semibold text-muted">{label}</div>
      <div className="mt-0.5 text-lg font-extrabold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="clay-inset rounded-[28px] px-6 py-10 text-center">
      <p className="font-bold">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "accent", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div className={cx("rounded-2xl px-4 py-3 text-sm shadow-[inset_2px_2px_5px_rgba(255,255,255,0.85),inset_-2px_-2px_6px_rgba(104,86,200,0.07)]", TONE_BG[tone])}>
      {children}
    </div>
  );
}

export const DAY_STATUS_LABEL: Record<DayStatus, string> = {
  done: "Completed",
  pending: "Awaiting approval",
  rejected: "Rejected",
  missed: "Missed",
  paused: "Paused for everyone",
  today: "Today",
  upcoming: "Upcoming",
  inactive: "Not active",
};

const DOT_STYLE: Record<DayStatus, string> = {
  done: "candy bg-gradient-to-br from-[#62d897] to-[#2fae6c] text-white",
  pending: "candy bg-gradient-to-br from-[#ffd88f] to-[#f4ae3d] text-[#6b3f00]",
  rejected: "candy bg-gradient-to-br from-[#ff93a7] to-[#e85a76] text-white line-through",
  missed: "bg-bad-soft text-bad shadow-[inset_2px_2px_4px_rgba(255,255,255,0.8)]",
  paused: "bg-pause-soft text-pause shadow-[inset_2px_2px_4px_rgba(255,255,255,0.8)]",
  today: "border-2 border-dashed border-accent bg-surface text-accent",
  upcoming: "clay-inset text-muted/70",
  inactive: "text-muted/40",
};

const DOT_ICON: Partial<Record<DayStatus, string>> = { done: "✓", pending: "…", missed: "✕", rejected: "✕", paused: "‖" };

export function DayDot({ status, label, size = 28 }: { status: DayStatus; label: string; size?: number }) {
  return (
    <span
      title={`${label}: ${DAY_STATUS_LABEL[status]}`}
      className={cx("inline-flex shrink-0 items-center justify-center rounded-[10px] text-[11px] font-extrabold", DOT_STYLE[status])}
      style={{ width: size, height: size }}
    >
      {DOT_ICON[status] ?? label}
    </span>
  );
}

export function Legend() {
  const items: DayStatus[] = ["done", "pending", "missed", "rejected", "paused", "today"];
  return (
    <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs text-muted">
      {items.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <DayDot status={s} label="" size={16} />
          {DAY_STATUS_LABEL[s]}
        </span>
      ))}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-bold text-accent hover:underline">
      {children}
    </Link>
  );
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="drop-shadow-[0_6px_8px_rgba(104,86,200,0.35)]">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a395ff" />
          <stop offset="1" stopColor="#6c5ce7" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="10" fill="url(#logo-g)" />
      <rect x="2" y="2" width="28" height="14" rx="8" fill="#fff" opacity="0.16" />
      <circle cx="12.5" cy="16.5" r="6.2" fill="none" stroke="#fff" strokeWidth="2.6" />
      <circle cx="19.5" cy="16.5" r="6.2" fill="none" stroke="#fff" strokeWidth="2.6" opacity="0.65" />
    </svg>
  );
}
