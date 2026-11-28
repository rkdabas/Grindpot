"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/forms";
import { btn, cx } from "./ui";

type Variant = Parameters<typeof btn>[0];
type Size = Parameters<typeof btn>[1];

export function SubmitButton({
  children,
  pendingText,
  variant = "primary",
  size = "md",
  className,
  formAction,
}: {
  children: ReactNode;
  pendingText?: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  formAction?: (fd: FormData) => void | Promise<void>;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} formAction={formAction} className={btn(variant, size, className)}>
      {pending ? (pendingText ?? "Working…") : children}
    </button>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (!state?.error && !state?.message) return null;
  return (
    <p role="status" className={cx("rounded-xl px-3 py-2 text-sm", state.error ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok")}>
      {state.error ?? state.message}
    </p>
  );
}

/** A form bound to a server action that returns FormState; shows the error/success message. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state?.ok) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={cx("space-y-3", className)}>
      {children}
      <FormMessage state={state} />
    </form>
  );
}

export function TimezoneField({ defaultValue = "UTC" }: { defaultValue?: string }) {
  const [tz, setTz] = useState(defaultValue);
  useEffect(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (local) setTz(local);
  }, []);
  return (
    <div>
      <label className="label" htmlFor="timezone">Timezone</label>
      <input id="timezone" name="timezone" className="input" value={tz} onChange={(e) => setTz(e.target.value)} />
      <p className="hint">Days roll over at midnight in this timezone for everyone in the bet.</p>
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const value = text.startsWith("/") && typeof window !== "undefined" ? window.location.origin + text : text;
  return (
    <button
      type="button"
      className={btn("secondary", "sm")}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? "Copied!" : label}
    </button>
  );
}
