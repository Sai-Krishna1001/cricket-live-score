import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeChoice = 'auto' | 'light' | 'dark';
type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'cricket-theme';
const ORDER: ThemeChoice[] = ['auto', 'light', 'dark'];

type ThemeContext = {
  theme: ThemeChoice;
  resolved: ResolvedTheme;
  setTheme: (value: ThemeChoice) => void;
  cycleTheme: () => void;
};

const Context = createContext<ThemeContext | null>(null);

function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'auto') return saved;
  } catch { /* storage unavailable */ }
  return 'auto';
}

function systemTheme(): ResolvedTheme {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch { return 'light'; }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(readChoice);
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme);
  const resolved: ResolvedTheme = theme === 'auto' ? system : theme;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystem(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#07131B' : '#071C2B');
  }, [resolved]);

  const value = useMemo<ThemeContext>(() => ({
    theme,
    resolved,
    setTheme: (next) => {
      setThemeState(next);
      try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
    },
    cycleTheme: () => {
      const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
      setThemeState(next);
      try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
    },
  }), [theme, resolved]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useTheme() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
