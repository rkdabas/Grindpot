import Link from "next/link";
import { btn } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="mt-2 text-sm text-muted">This page doesn&apos;t exist, or you&apos;re not a member of this bet.</p>
      <Link href="/" className={btn("primary", "md", "mt-6")}>Go home</Link>
    </div>
  );
}
