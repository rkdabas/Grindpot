export type FormState = { error?: string; message?: string; ok?: boolean } | undefined;

export const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

export function int(fd: FormData, key: string): number {
  const s = str(fd, key);
  return /^-?\d+$/.test(s) ? Number(s) : NaN;
}

export const inRange = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

/** Only allow same-site relative redirects. */
export function safeNext(v: FormDataEntryValue | string | null | undefined): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "/";
}
