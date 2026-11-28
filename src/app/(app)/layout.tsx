import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "@/actions/auth";
import { AppNav, MobileTabBar } from "@/components/nav";
import { HeaderBar, Main, SignedOutActions } from "@/components/SiteHeader";
import { btn } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { getCurrentUser } from "@/server/auth";
import { unreadCount } from "@/server/notify";

/** Pages that depend on who is signed in: the header shows their avatar, notifications and log out. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const unread = user ? await unreadCount(user.id) : 0;
  return (
    <>
      <HeaderBar>
        {user ? (
          <div className="flex items-center gap-1">
            <AppNav unread={unread} />
            {/* Prefetched like the nav tabs, so opening the profile doesn't wait on the server. */}
            <Link href="/profile" prefetch className="rounded-full p-1 transition hover:scale-105" aria-label="Your profile">
              <UserAvatar name={user.name} id={user.id} size={30} />
            </Link>
            <form action={logout}>
              <button className={btn("ghost", "sm", "max-lg:hidden")}>Log out</button>
            </form>
          </div>
        ) : (
          <SignedOutActions />
        )}
      </HeaderBar>
      <Main>
        {/* Room for the phone's bottom tab bar. */}
        <div className={user ? "pb-24 md:pb-0" : undefined}>{children}</div>
      </Main>
      {user && <MobileTabBar unread={unread} />}
    </>
  );
}
