"use client";

// Weekly leaderboard as a line chart: one line per member, one x position per scored week.
// "Score" plots each week's score against the pass mark; "Rank" plots the weekly position.
// Colors follow the member (join order), never their rank. Hover or arrow keys show every member for a week.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatMoney } from "@/lib/format";
import { cx } from "./ui";

export interface ChartWeek {
  label: string; // "W3"
  range: string; // "Nov 19 – 25"
  short: string; // "Nov 19"
  threshold: number;
}

export interface ChartPoint {
  pct: number | null; // null = no active days (exempt)
  rank: number | null;
  passed: boolean;
  penalty: number;
  completed: number;
  eligible: number;
}

export interface ChartSeries {
  id: string;
  name: string;
  slot: number; // 1-8, fixed per member
  me: boolean;
  points: (ChartPoint | null)[]; // null = not in the bet that week
}

type Mode = "score" | "rank";

const HEIGHT = 260;
const M = { top: 14, bottom: 42, left: 44 };
const LABEL_GAP = 15; // minimum vertical distance between direct end-labels

export function LeaderboardChart({ weeks, series, currency }: { weeks: ChartWeek[]; series: ChartSeries[]; currency: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [mode, setMode] = useState<Mode>("score");
  const [active, setActive] = useState<number | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = weeks.length;
  const maxRank = Math.max(1, ...series.flatMap((s) => s.points.map((p) => p?.rank ?? 0)));
  const value = (p: ChartPoint | null) => (p === null ? null : mode === "score" ? p.pct : p.rank);

  const plotH = HEIGHT - M.top - M.bottom;
  const y = (v: number) =>
    mode === "score" ? M.top + plotH * (1 - v / 100) : maxRank === 1 ? M.top + plotH / 2 : M.top + (plotH * (v - 1)) / (maxRank - 1);

  // Direct labels at the right end, only when they fit without colliding (otherwise the legend and tooltip carry names).
  const endLabels = useMemo(() => {
    if (series.length > 4 || n === 0) return null;
    const ends = series
      .map((s) => ({ s, v: value(s.points[n - 1]) }))
      .filter((e): e is { s: ChartSeries; v: number } => e.v !== null)
      .map((e) => ({ ...e, y: y(e.v) }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < LABEL_GAP) return null;
    return ends;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series, n, mode, maxRank]);

  const right = endLabels?.length ? 78 : 18;
  const plotW = width - M.left - right;
  const pad = n > 1 ? 10 : 0;
  const x = (i: number) => (n <= 1 ? M.left + plotW / 2 : M.left + pad + ((plotW - 2 * pad) * i) / (n - 1));
  const spacing = n > 1 ? (plotW - 2 * pad) / (n - 1) : plotW;
  const labelEvery = Math.max(1, Math.ceil(30 / spacing));
  const dateEvery = Math.max(1, Math.ceil(52 / spacing));

  const yTicks = mode === "score" ? [0, 25, 50, 75, 100] : Array.from({ length: maxRank }, (_, i) => i + 1);

  function onMove(e: PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left + M.left;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setActive(best);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? n) - 1));
    else if (e.key === "ArrowRight") setActive((a) => Math.min(n - 1, (a ?? -1) + 1));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  }

  // Threshold as a step line (the pass mark can change between weeks).
  const thresholdPath =
    mode === "score"
      ? weeks
          .map((w, i) => {
            const x0 = i === 0 ? M.left : (x(i - 1) + x(i)) / 2;
            const x1 = i === n - 1 ? M.left + plotW : (x(i) + x(i + 1)) / 2;
            return `${i === 0 ? "M" : "L"}${x0},${y(w.threshold)}L${x1},${y(w.threshold)}`;
          })
          .join("")
      : "";

  const dim = (id: string) => focus !== null && focus !== id;
  const money = (v: number) => formatMoney(v, currency);
  const tip = active !== null ? weeks[active] : null;
  const tipRows =
    active === null
      ? []
      : series
          .map((s) => ({ s, p: s.points[active] }))
          .filter((r): r is { s: ChartSeries; p: ChartPoint } => r.p !== null)
          .sort((a, b) => (a.p.rank ?? 99) - (b.p.rank ?? 99) || a.s.name.localeCompare(b.s.name));
  const tipLeft = active === null ? 0 : x(active) > width / 2 ? x(active) - 12 : x(active) + 12;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-1.5" aria-label="Members">
          {series.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onPointerEnter={() => setFocus(s.id)}
                onPointerLeave={() => setFocus(null)}
                onFocus={() => setFocus(s.id)}
                onBlur={() => setFocus(null)}
                className={cx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition", dim(s.id) && "opacity-50")}
              >
                <span aria-hidden className="h-0.5 w-3.5 rounded-full" style={{ background: `var(--series-${s.slot})` }} />
                {s.name.split(" ")[0]}
                {s.me && <span className="text-muted">(you)</span>}
              </button>
            </li>
          ))}
        </ul>
        <div role="tablist" aria-label="Chart" className="inline-flex rounded-xl border p-0.5 text-sm">
          {(["score", "rank"] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cx("rounded-[10px] px-3 py-1 font-medium transition", mode === m ? "bg-surface-2 text-fg" : "text-muted hover:text-fg")}
            >
              {m === "score" ? "Score %" : "Rank"}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={wrap}
        className="relative rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-accent/25"
        tabIndex={0}
        role="figure"
        aria-label={`${mode === "score" ? "Weekly score" : "Weekly rank"} of each member over ${n} week${n === 1 ? "" : "s"}. Use the left and right arrow keys to read each week.`}
        onKeyDown={onKey}
        onFocus={() => setActive((a) => a ?? n - 1)}
        onBlur={() => setActive(null)}
      >
        <svg width="100%" height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} className="block overflow-visible" aria-hidden>
          {/* grid + y axis */}
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + plotW} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)" style={{ fontVariantNumeric: "tabular-nums" }}>
                {mode === "score" ? `${t}%` : `#${t}`}
              </text>
            </g>
          ))}

          {/* x axis labels */}
          {weeks.map((w, i) => (
            <g key={w.label} opacity={active === null || active === i ? 1 : 0.55}>
              {i % labelEvery === 0 || i === n - 1 ? (
                <text x={x(i)} y={HEIGHT - M.bottom + 17} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--fg)">
                  {w.label}
                </text>
              ) : null}
              {i % dateEvery === 0 || i === n - 1 ? (
                <text x={x(i)} y={HEIGHT - M.bottom + 31} textAnchor="middle" fontSize={10} fill="var(--muted)">
                  {w.short}
                </text>
              ) : null}
            </g>
          ))}

          {/* pass mark (labelled in the key below, so it never collides with a line) */}
          {mode === "score" && <path d={thresholdPath} fill="none" stroke="var(--muted)" strokeWidth={1.25} strokeDasharray="5 4" />}

          {/* crosshair */}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + plotH} stroke="var(--muted)" strokeWidth={1} opacity={0.6} />}

          {/* lines */}
          {series.map((s) => {
            const segs: string[] = [];
            let cur = "";
            s.points.forEach((p, i) => {
              const v = value(p);
              if (v === null) {
                if (cur) segs.push(cur);
                cur = "";
              } else cur += `${cur ? "L" : "M"}${x(i)},${y(v)}`;
            });
            if (cur) segs.push(cur);
            return (
              <g key={s.id} opacity={dim(s.id) ? 0.18 : 1} style={{ transition: "opacity 150ms" }}>
                {segs.map((d, i) => (
                  <path key={i} d={d} fill="none" stroke={`var(--series-${s.slot})`} strokeWidth={focus === s.id ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" />
                ))}
                {s.points.map((p, i) => {
                  const v = value(p);
                  if (v === null || p === null) return null;
                  const big = active === i;
                  // Filled dot = passed, hollow dot = below the pass mark. The surface ring keeps dots legible where lines cross.
                  return p.passed ? (
                    <circle key={i} cx={x(i)} cy={y(v)} r={big ? 5.5 : 4} fill={`var(--series-${s.slot})`} stroke="var(--surface)" strokeWidth={2} />
                  ) : (
                    <circle key={i} cx={x(i)} cy={y(v)} r={big ? 5.5 : 4.5} fill="var(--surface)" stroke={`var(--series-${s.slot})`} strokeWidth={2} />
                  );
                })}
              </g>
            );
          })}

          {/* direct end labels */}
          {endLabels?.map((e) => (
            <text key={e.s.id} x={x(n - 1) + 10} y={e.y} dy="0.32em" fontSize={11} fill="var(--fg)" opacity={dim(e.s.id) ? 0.35 : 1}>
              {e.s.me ? "You" : e.s.name.split(" ")[0]}
            </text>
          ))}

          {/* hover target: the whole plot, snapping to the nearest week */}
          <rect
            x={M.left}
            y={M.top}
            width={Math.max(0, plotW)}
            height={plotH}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setActive(null)}
            style={{ cursor: "crosshair" }}
          />
        </svg>

        {tip && (
          <div
            role="status"
            className="pointer-events-none absolute top-2 z-10 w-56 rounded-xl border bg-surface p-3 text-xs shadow-lg"
            style={x(active!) > width / 2 ? { right: width - tipLeft } : { left: tipLeft }}
          >
            <div className="font-semibold text-fg">
              {tip.label} · {tip.range}
            </div>
            <div className="mb-2 text-muted">Pass mark {tip.threshold}%</div>
            <ul className="space-y-1.5">
              {tipRows.map(({ s, p }) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: `var(--series-${s.slot})` }} />
                  <span className="w-9 shrink-0 font-semibold text-fg tabular-nums">
                    {mode === "score" ? (p.pct === null ? "–" : `${p.pct}%`) : p.rank ? `#${p.rank}` : "–"}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted">
                    {s.me ? "You" : s.name.split(" ")[0]}
                    {mode === "rank" && p.pct !== null && ` · ${p.pct}%`}
                  </span>
                  <span className={cx("shrink-0 tabular-nums", p.passed ? "text-muted" : "text-bad")}>
                    {p.pct === null ? "exempt" : p.passed ? `${p.completed}/${p.eligible}` : `+${money(p.penalty)}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" aria-hidden><circle cx="5" cy="5" r="4" fill="var(--muted)" /></svg>
          Passed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" aria-hidden><circle cx="5" cy="5" r="3.5" fill="none" stroke="var(--muted)" strokeWidth="1.5" /></svg>
          Below the pass mark (paid into the pool)
        </span>
        {mode === "score" && (
          <span className="inline-flex items-center gap-1.5">
            <svg width="16" height="10" aria-hidden><line x1="0" x2="16" y1="5" y2="5" stroke="var(--muted)" strokeWidth="1.25" strokeDasharray="4 3" /></svg>
            Pass mark{new Set(weeks.map((w) => w.threshold)).size === 1 ? ` (${weeks[0].threshold}%)` : ""}
          </span>
        )}
        <span>A gap means no active days that week.</span>
      </div>
    </div>
  );
}
