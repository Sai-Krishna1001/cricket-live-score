import { doc, getDoc, runTransaction, serverTimestamp, setDoc, deleteDoc } from 'firebase/firestore';
import { db, hasFirebase } from './firebase';
import { uid } from './id';

const STALE_MS = 30000;
function myScorerId() {
  try {
    const existing = sessionStorage.getItem('pcl_scorer_id');
    if (existing) return existing;
    const id = uid('scorer');
    sessionStorage.setItem('pcl_scorer_id', id);
    return id;
  } catch { return uid('scorer'); }
}
const MY_SCORER_ID = myScorerId();

async function isFresh(data: Record<string, unknown> | undefined, now: number) {
  if (!data) return false;
  const ts = data.updatedAt as { toMillis?: () => number } | undefined;
  const at = ts?.toMillis ? ts.toMillis() : Number(data.claimedAtMs || 0);
  return now - at < STALE_MS;
}

/** Returns true when this device holds the active scoring lock. */
export async function claimScorerLock(slug: string, matchId: string): Promise<boolean> {
  if (!hasFirebase || !db) return true;
  const ref = doc(db, 'tournaments', slug, 'locks', matchId);
  const now = Date.now();
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.data() as Record<string, unknown> | undefined;
      if (snap.exists() && data?.scorerId !== MY_SCORER_ID && await isFresh(data, now)) return false;
      tx.set(ref, { scorerId: MY_SCORER_ID, updatedAt: serverTimestamp(), claimedAtMs: now }, { merge: true });
      return true;
    });
  } catch {
    return false;
  }
}

export async function releaseScorerLock(slug: string, matchId: string) {
  if (!hasFirebase || !db) return;
  const ref = doc(db, 'tournaments', slug, 'locks', matchId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists() && snap.data()?.scorerId === MY_SCORER_ID) await deleteDoc(ref);
  } catch { /* best effort */ }
}

export async function touchScorerLock(slug: string, matchId: string) {
  if (!hasFirebase || !db) return;
  const ref = doc(db, 'tournaments', slug, 'locks', matchId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      if (snap.data()?.scorerId === MY_SCORER_ID) await setDoc(ref, { updatedAt: serverTimestamp(), claimedAtMs: Date.now() }, { merge: true });
    } else {
      await claimScorerLock(slug, matchId);
    }
  } catch { /* best effort */ }
}
