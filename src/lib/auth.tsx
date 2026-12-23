import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword, getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import { app, hasFirebase } from './firebase';

type AuthCtx = {
  user: User | null;
  ready: boolean;
  enabled: boolean;
  signUp: (email: string, password: string) => Promise<User>;
  signIn: (email: string, password: string) => Promise<User>;
  signOutUser: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);
const auth = app ? getAuth(app) : null;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(!hasFirebase || !auth);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => { setUser(u); setReady(true); });
  }, []);

  const value = useMemo<AuthCtx>(() => ({
    user,
    ready,
    enabled: Boolean(auth),
    signUp: async (email, password) => {
      if (!auth) throw new Error('Firebase Auth is not configured');
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      setUser(cred.user); // Avoid the onAuthStateChanged race on the next action.
      return cred.user;
    },
    signIn: async (email, password) => {
      if (!auth) throw new Error('Firebase Auth is not configured');
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      setUser(cred.user);
      return cred.user;
    },
    signOutUser: async () => {
      if (auth) await signOut(auth);
      setUser(null);
    },
  }), [user, ready]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside provider');
  return v;
}

/** Turn raw Firebase error codes into messages an organizer can act on. */
export function friendlyAuthError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('auth/configuration-not-found') || msg.includes('CONFIGURATION_NOT_FOUND') || msg.includes('auth/operation-not-allowed')) {
    return 'Email sign-in is not enabled for this Firebase project. In Firebase Console, open Authentication → Sign-in method → enable Email/Password, then try again.';
  }
  if (msg.includes('auth/email-already-in-use')) return 'This email already has an account. Tap Sign in instead.';
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) return 'Wrong email or password.';
  if (msg.includes('auth/weak-password')) return 'Password must be at least 6 characters.';
  if (msg.includes('auth/invalid-email')) return 'Enter a valid email address.';
  if (msg.includes('auth/too-many-requests')) return 'Too many attempts. Wait a few minutes and try again.';
  if (msg.includes('auth/network-request-failed')) return 'Network error. Check your connection and try again.';
  if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
    return 'Permission denied. Make sure you are signed in as the owner and Firestore rules are deployed.';
  }
  if (msg.includes('unavailable')) return 'Could not reach the server. Check your connection and try again.';
  return msg;
}
