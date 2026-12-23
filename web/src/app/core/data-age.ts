// How old the price snapshot is. The hosted site depends on GitHub's scheduler,
// which often runs hours late, so the age is shown instead of assumed.

/** Older than this and the dashboard warns. */
export const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

export function ageLabel(fetchedAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - fetchedAt) / 60_000));
  if (minutes < 60) return `${minutes} min old`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ${minutes % 60} min old` : `${Math.floor(hours / 24)} days old`;
}

export function isStale(fetchedAt: number, now: number): boolean {
  return now - fetchedAt > STALE_AFTER_MS;
}
