import { Analytics } from "@vercel/analytics/next";
import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Grindpot", template: "%s · Grindpot" },
  description: "Make daily bets with friends, post proof, and settle the pool together.",
};

export const viewport: Viewport = {
  themeColor: "#f6f3fb",
  colorScheme: "light",
};

// A rounded typeface suits the soft clay look.
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito", display: "swap" });

// The root layout reads no cookies, so public pages (log in, sign up, privacy, terms) can be prebuilt and served
// instantly from the CDN. Signed-in pages add the account header in app/(app)/layout.tsx.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={nunito.variable}>
      <body className="min-h-dvh font-sans">
        {children}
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
