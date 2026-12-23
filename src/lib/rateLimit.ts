const KEY = 'pcl_pin_attempts';
const WINDOW_MS = 600000; // 10 minutes
type Attempt = { count: number; firstAt: number; until: number };

function read(): Record<string, Attempt> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, Attempt>;
  } catch {
    return {};
  }
}

function write(all: Record<string, Attempt>) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

/** Seconds remaining before another PIN attempt is allowed for this scope. */
export function lockSeconds(scope: string): number {
  const a = read()[scope];
  return a && a.until > Date.now() ? Math.ceil((a.until - Date.now()) / 1000) : 0;
}

/** Register one failed PIN attempt; locks for 10 minutes after 5 failures in a 10-minute window. */
export function recordFailure(scope: string): number {
  const now = Date.now();
  const all = read();
  const prev = all[scope];
  if (prev && prev.until > now) {
    all[scope] = { ...prev, count: prev.count + 1 };
    write(all);
    return lockSeconds(scope);
  }
  const withinWindow = prev && Number.isFinite(prev.firstAt) && now - prev.firstAt < WINDOW_MS;
  const count = withinWindow ? prev.count + 1 : 1;
  all[scope] = {
    count,
    firstAt: withinWindow ? prev.firstAt : now,
    until: count >= 5 ? now + WINDOW_MS : 0,
  };
  write(all);
  return lockSeconds(scope);
}

export function clearFailures(scope: string) {
  const all = read();
  delete all[scope];
  write(all);
}
