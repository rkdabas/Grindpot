import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import Link from "next/link";
import { logout } from "@/actions/auth";
import { UnreadBell } from "@/components/nav";
import { btn, Logo } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { getCurrentUser } from "@/server/auth";
import { unreadCount } from "@/server/notify";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Grindpot", template: "%s · Grindpot" },
  description: "Make daily bets with friends, post proof, and settle up every month.",
};

export const viewport: Viewport = {
  themeColor: "#f6f3fb",
  colorScheme: "light",
};

// A rounded typeface suits the soft clay look.
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito", display: "swap" });

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="en" className={nunito.variable}>
      <body className="min-h-dvh font-sans">
        <header className="sticky top-0 z-20 px-3 pt-3 sm:px-4">
          <div className="clay mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 rounded-[24px] bg-surface/90 px-3 backdrop-blur sm:px-4">
            <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
              <Logo />
              Grindpot
            </Link>
            {user ? (
              <div className="flex items-center gap-1">
                <UnreadBell initial={await unreadCount(user.id)} />
                <Link href="/profile" className="rounded-full p-1 transition hover:scale-105" aria-label="Your profile">
                  <UserAvatar name={user.name} id={user.id} size={30} />
                </Link>
                <form action={logout}>
                  <button className={btn("ghost", "sm", "hidden sm:inline-flex")}>Log out</button>
                </form>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link href="/login" className={btn("ghost", "sm")}>Log in</Link>
                <Link href="/signup" className={btn("primary", "sm")}>Sign up</Link>
              </div>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">{children}</main>
        <footer className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pt-2 pb-8 text-xs text-muted">
          <span>© {new Date().getFullYear()} Grindpot · play money only</span>
          <Link href="/privacy" className="font-bold hover:text-fg">Privacy</Link>
          <Link href="/terms" className="font-bold hover:text-fg">Terms</Link>
        </footer>
        {/* Vercel Web Analytics (cookieless page views). Its script only exists on Vercel, so skip it elsewhere. */}
        {process.env.VERCEL && <Analytics />}
      </body>
    </html>
  );
}
