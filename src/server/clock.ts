// One place to read the time, so tests and demos can pin it with FAKE_NOW=2026-12-01T09:00:00Z.
export function now(): Date {
  const fake = process.env.FAKE_NOW;
  return fake ? new Date(fake) : new Date();
}

export const nowIso = () => now().toISOString();
