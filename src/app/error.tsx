"use client";

import { btn } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">{process.env.NODE_ENV === "production" ? "Please try again." : error.message}</p>
      <button onClick={reset} className={btn("primary", "md", "mt-6")}>Try again</button>
    </div>
  );
}
