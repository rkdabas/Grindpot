import Link from "next/link";
import type { ReactNode } from "react";
import { logout } from "@/actions/auth";
import { UnreadBell } from "@/components/nav";
import { HeaderBar, Main, SignedOutActions } from "@/components/SiteHeader";
import { btn } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { getCurrentUser } from "@/server/auth";
import { unreadCount } from "@/server/notify";

/** Pages that depend on who is signed in: the header shows their avatar, notifications and log out. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <>
      <HeaderBar>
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
          <SignedOutActions />
        )}
      </HeaderBar>
      <Main>{children}</Main>
    </>
  );
}
