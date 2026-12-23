import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db, hasFirebase } from './firebase';
import { uid } from './id';
import { isLeaseFresh } from './scoringLease';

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

/** Returns true when this device holds the active scoring lock. */
export async function claimScorerLock(slug: string, matchId: string): Promise<boolean> {
  if (!hasFirebase || !db) return true;
  const ref = doc(db, 'tournaments', slug, 'locks', matchId);
  const now = Date.now();
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.data() as Record<string, unknown> | undefined;
      if (snap.exists() && data?.scorerId !== MY_SCORER_ID && isLeaseFresh(data, now)) return false;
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
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists() && snap.data()?.scorerId === MY_SCORER_ID) tx.delete(ref);
    });
  } catch { /* best effort */ }
}

