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
      return cred.user;
    },
    signIn: async (email, password) => {
      if (!auth) throw new Error('Firebase Auth is not configured');
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      return cred.user;
    },
    signOutUser: async () => { if (auth) await signOut(auth); },
  }), [user, ready]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside provider');
  return v;
}
