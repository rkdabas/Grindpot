import type { ReactNode } from "react";
import { HeaderBar, Main, SignedOutActions } from "@/components/SiteHeader";

/** Public pages (log in, sign up, privacy, terms): no account lookup, so they're prebuilt and load instantly. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <HeaderBar>
        <SignedOutActions />
      </HeaderBar>
      <Main>{children}</Main>
    </>
  );
}
