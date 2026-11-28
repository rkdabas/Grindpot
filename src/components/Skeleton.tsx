// Placeholder shown instantly while a page loads, so navigation feels immediate.

import { cx } from "./ui";

const Bar = ({ className }: { className?: string }) => <div className={cx("animate-pulse rounded-full bg-surface-2", className)} />;

export function CardSkeleton({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cx("clay space-y-3 p-5 sm:p-6", className)} aria-hidden>
      <Bar className="h-4 w-1/3" />
      {Array.from({ length: lines }, (_, i) => (
        <Bar key={i} className={cx("h-3", i % 3 === 2 ? "w-2/3" : "w-full")} />
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]" role="status" aria-label="Loading">
      <div className="space-y-5">
        <CardSkeleton lines={4} />
        <CardSkeleton lines={6} />
      </div>
      <div className="space-y-5">
        <CardSkeleton lines={3} />
        <CardSkeleton lines={4} />
      </div>
    </div>
  );
}
