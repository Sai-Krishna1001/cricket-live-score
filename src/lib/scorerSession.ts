/**
 * Per-tab scorer authorisation bound to the signed-in scorer account, match PIN and slug.
 * Rotating the PIN or revoking the scorer invitation invalidates authorised tabs.
 */
function key(slug: string, matchId: string) {
  return `scorer:${slug}:${matchId}`;
}

function token(slug: string, matchId: string, pin: string, email: string) {
  const input = `pcl:scorer:${slug}:${matchId}:${email.toLowerCase()}:${pin}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function grantScorerAccess(slug: string, matchId: string, pin: string, email = '') {
  try { sessionStorage.setItem(key(slug, matchId), token(slug, matchId, pin, email)); } catch { /* storage blocked */ }
}

export function hasScorerAccess(slug: string, matchId: string, pin?: string, email = ''): boolean {
  if (!pin) return false;
  try { return sessionStorage.getItem(key(slug, matchId)) === token(slug, matchId, pin, email); }
  catch { return false; }
}

export function revokeScorerAccess(slug: string, matchId: string) {
  try { sessionStorage.removeItem(key(slug, matchId)); } catch { /* storage blocked */ }
}
