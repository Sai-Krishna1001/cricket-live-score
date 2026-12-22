const KEY = 'pcl_pin_attempts';
type Attempt = { count: number; until: number };

function read(): Record<string, Attempt> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, Attempt>;
  } catch {
    return {};
  }
}

/** Seconds remaining before another PIN attempt is allowed for this scope. */
export function lockSeconds(scope: string): number {
  const a = read()[scope];
  return a && a.until > Date.now() ? Math.ceil((a.until - Date.now()) / 1000) : 0;
}

/** Register one failed PIN attempt; locks for 10 minutes after 5 failures. */
export function recordFailure(scope: string): number {
  const all = read();
  const prev = all[scope];
  const count = prev && prev.until > Date.now() ? prev.count + 1 : 1;
  all[scope] = { count, until: count >= 5 ? Date.now() + 600000 : 0 };
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* ignore */ }
  return lockSeconds(scope);
}

export function clearFailures(scope: string) {
  const all = read();
  delete all[scope];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* ignore */ }
}
