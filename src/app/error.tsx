"use client";

import { btn } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <div className="text-4xl" aria-hidden>🛠️</div>
      <h1 className="mt-2 text-xl font-extrabold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">
        {process.env.NODE_ENV === "production"
          ? "If Grindpot was just updated, reloading the page fixes this. Your data is safe."
          : error.message}
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <button onClick={() => window.location.reload()} className={btn("primary")}>Reload page</button>
        <button onClick={reset} className={btn("secondary")}>Try again</button>
      </div>
    </div>
  );
}
