"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
// Same "full" prefetch that <Link prefetch> does, for router.prefetch().
import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "./ui";

/** A tab's look; it lights up the moment it's tapped, even if the page still has to load. */
function TabLabel({ active, children }: { active: boolean; children: ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span
      className={cx(
        "block rounded-2xl px-4 py-2 text-sm font-bold transition",
        active || pending ? "clay-sm text-accent" : "text-muted hover:text-fg",
        pending && "animate-pulse",
      )}
    >
      {children}
    </span>
  );
}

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

  // Links only prefetch once they're on screen, and on a phone the last tabs (Settings) start off-screen
  // because the strip scrolls sideways, so tapping them waited on the server. Prefetch every tab up front,
  // and again whenever the strip is touched (prefetched pages go stale after a minute; already-fresh ones
  // are skipped), so each tab opens instantly.
  const router = useRouter();
  const prefetchAll = () => {
    for (const t of tabs) router.prefetch(t.href, { kind: PrefetchKind.FULL });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(prefetchAll, [betId]);

  return (
    <nav className="-mx-4 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0" onPointerDown={prefetchAll} onTouchStart={prefetchAll}>
      <ul className="clay-inset flex min-w-max gap-1 rounded-[20px] p-1.5">
        {tabs.map((t) => {
          const active = t.href === base ? path === base : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link href={t.href} prefetch aria-current={active ? "page" : undefined} className="block rounded-2xl">
                <TabLabel active={active}>{t.label}</TabLabel>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const ICONS: Record<string, ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  activity: (
    <>
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </>
  ),
  bets: (
    <>
      <rect x="3" y="4" width="18" height="6" rx="2" />
      <rect x="3" y="14" width="18" height="6" rx="2" />
    </>
  ),
  create: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
};

const NAV = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/activity", label: "Activity", icon: "activity" },
  { href: "/bets", label: "Bets", icon: "bets" },
  { href: "/bets/new", label: "Create bet", icon: "create" },
] as const;

function isActive(href: string, path: string) {
  if (href === "/") return path === "/";
  if (href === "/bets") return path === "/bets" || (path.startsWith("/bets/") && path !== "/bets/new");
  return path === href || path.startsWith(href + "/");
}

function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {ICONS[name]}
    </svg>
  );
}

/** Unread count, refreshed every 30 seconds. */
function useUnread(initial: number) {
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
  return count;
}

const Dot = ({ count, className }: { count: number; className?: string }) =>
  count > 0 ? (
    <span className={cx("candy min-w-4 rounded-full bg-bad-solid px-1 text-center text-[10px] leading-4 font-extrabold text-white", className)}>
      {count > 99 ? "99+" : count}
    </span>
  ) : null;

/** Main navigation in the header, on wide screens. */
export function AppNav({ unread }: { unread: number }) {
  const path = usePathname();
  const count = useUnread(unread);
  return (
    <nav aria-label="Main" className="hidden md:block">
        <ul className="clay-inset flex items-center gap-1 rounded-[18px] p-1">
          {NAV.map((item) => {
            const active = isActive(item.href, path);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  prefetch
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "relative flex items-center gap-1.5 rounded-[14px] px-3 py-1.5 text-sm font-bold transition",
                    active ? "clay-sm text-accent" : "text-muted hover:text-fg",
                  )}
                >
                  <Icon name={item.icon} className="h-4 w-4" />
                  {item.label}
                  {item.icon === "activity" && <Dot count={count} />}
                </Link>
              </li>
            );
          })}
        </ul>
    </nav>
  );
}

/** The same navigation as a bottom tab bar on phones. Render it outside the header (the header's blur would trap it). */
export function MobileTabBar({ unread }: { unread: number }) {
  const path = usePathname();
  const count = useUnread(unread);
  return (
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        <ul className="clay mx-auto grid max-w-md grid-cols-4 rounded-[24px] bg-surface/95 p-1.5 backdrop-blur">
          {NAV.map((item) => {
            const active = isActive(item.href, path);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  prefetch
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "relative flex flex-col items-center gap-0.5 rounded-[18px] py-1.5 text-[11px] font-bold transition",
                    active ? "clay-inset text-accent" : "text-muted",
                  )}
                >
                  <Icon name={item.icon} />
                  {item.label}
                  {item.icon === "activity" && <Dot count={count} className="absolute top-0.5 right-[calc(50%-20px)]" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
  );
}
