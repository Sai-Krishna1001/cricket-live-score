import { initializeApp, getApps } from 'firebase/app';
import { getFirestore, initializeFirestore, memoryLocalCache } from 'firebase/firestore';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const hasFirebase = Boolean(config.apiKey && config.projectId && config.appId);

export const app = hasFirebase ? (getApps()[0] ?? initializeApp(config)) : null;

// Optional fields (ownerUid, resultTextTe, target, ...) are undefined on new docs.
// Ignore them so Firestore writes never fail with "Unsupported field value: undefined".
// Memory-only cache prevents stale demo/old-game data from ever flashing before the
// live server snapshot loads on share links; in-tab offline writes are still queued.
function connectFirestore() {
  if (!app) return null;
  try {
    return initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: memoryLocalCache() });
  } catch {
    return getFirestore(app);
  }
}

export const db = connectFirestore();
