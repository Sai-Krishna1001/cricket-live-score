/**
 * Per-tab scorer authorisation bound to the current match PIN.
 * When an admin changes the PIN, previously authorised tabs stop scoring
 * immediately instead of keeping an indefinite "1" flag in sessionStorage.
 */
function key(slug: string, matchId: string) {
  return `scorer:${slug}:${matchId}`;
}

function token(slug: string, matchId: string, pin: string) {
  const input = `pcl:scorer:${slug}:${matchId}:${pin}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function grantScorerAccess(slug: string, matchId: string, pin: string) {
  try { sessionStorage.setItem(key(slug, matchId), token(slug, matchId, pin)); } catch { /* storage blocked */ }
}

export function hasScorerAccess(slug: string, matchId: string, pin?: string): boolean {
  if (!pin) return false;
  try { return sessionStorage.getItem(key(slug, matchId)) === token(slug, matchId, pin); }
  catch { return false; }
}

export function revokeScorerAccess(slug: string, matchId: string) {
  try { sessionStorage.removeItem(key(slug, matchId)); } catch { /* storage blocked */ }
}
