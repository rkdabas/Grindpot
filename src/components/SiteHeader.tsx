import Link from "next/link";
import type { ReactNode } from "react";
import { btn, Logo } from "./ui";

/** The floating clay header bar; the right-hand side differs between signed-in and public pages. */
export function HeaderBar({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 px-3 pt-3 sm:px-4">
      <div className="clay mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 rounded-[24px] bg-surface/90 px-3 backdrop-blur sm:px-4">
        <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
          <Logo />
          Grindpot
        </Link>
        {children}
      </div>
    </header>
  );
}

export function SignedOutActions() {
  return (
    <div className="flex items-center gap-2">
      <Link href="/login" className={btn("ghost", "sm")}>Log in</Link>
      <Link href="/signup" className={btn("primary", "sm")}>Sign up</Link>
    </div>
  );
}

export const Main = ({ children }: { children: ReactNode }) => <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">{children}</main>;
