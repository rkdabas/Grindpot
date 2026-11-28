"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cx } from "./ui";

export function TabNav({ betId }: { betId: string }) {
  const path = usePathname();
  const base = `/bets/${betId}`;
  const tabs = [
    { href: base, label: "Today" },
    { href: `${base}/calendar`, label: "Calendar & pauses" },
    { href: `${base}/weeks`, label: "Leaderboard" },
    { href: `${base}/pool`, label: "Pool" },
    { href: `${base}/settings`, label: "Settings" },
  ];
  return (
    <nav className="-mx-4 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
      <ul className="clay-inset flex min-w-max gap-1 rounded-[20px] p-1.5">
        {tabs.map((t) => {
          const active = t.href === base ? path === base : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                prefetch
                aria-current={active ? "page" : undefined}
                className={cx(
                  "block rounded-2xl px-4 py-2 text-sm font-bold transition",
                  active ? "clay-sm text-accent" : "text-muted hover:text-fg",
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Bell icon with an unread count that refreshes every 30 seconds. */
export function UnreadBell({ initial }: { initial: number }) {
  const [count, setCount] = useState(initial);
  useEffect(() => setCount(initial), [initial]);
  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const res = await fetch("/api/notifications/unread", { cache: "no-store" });
        if (res.ok) setCount((await res.json()).count);
      } catch {
        /* offline: keep the last count */
      }
    }, 30_000);
    return () => clearInterval(id);
  }, []);
  return (
    <Link
      href="/notifications"
      aria-label={`Notifications${count ? `, ${count} unread` : ""}`}
      className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl text-muted transition hover:bg-accent-soft hover:text-accent"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {count > 0 && (
        <span className="candy absolute top-0.5 right-0.5 min-w-4 rounded-full bg-bad-solid px-1 text-center text-[10px] leading-4 font-extrabold text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
