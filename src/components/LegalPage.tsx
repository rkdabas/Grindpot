import type { ReactNode } from "react";

export const CONTACT_EMAIL = "rajatkumardabas@gmail.com";
export const LEGAL_UPDATED = "28 November 2026";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="clay mx-auto max-w-3xl space-y-5 p-6 text-[15px] leading-relaxed sm:p-8 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-extrabold [&_li]:ml-5 [&_li]:list-disc [&_a]:font-bold [&_a]:text-accent">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted">Last updated {LEGAL_UPDATED}</p>
      </header>
      {children}
    </article>
  );
}
