export const STALE_MS = 30000;

/** A scorer lease is active only if its heartbeat is recent. */
export function isLeaseFresh(data: Record<string, unknown> | undefined, now: number): boolean {
  if (!data) return false;
  const ts = data.updatedAt as { toMillis?: () => number } | undefined;
  const at = ts?.toMillis ? ts.toMillis() : Number(data.claimedAtMs || 0);
  return Number.isFinite(at) && now - at < STALE_MS;
}
