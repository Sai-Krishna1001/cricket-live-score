import { useI18n } from '../lib/i18n';
import type { MatchStatus } from '../lib/types';

export function StatusPill({ status }: { status: MatchStatus }) {
  const { t } = useI18n();
  const map: Record<MatchStatus, { label: string; cls: string }> = {
    live: { label: t('live'), cls: 'pill-live' },
    upcoming: { label: t('upcoming'), cls: 'pill-upcoming' },
    innings_break: { label: t('inningsBreak'), cls: 'pill-upcoming' },
    completed: { label: t('completed'), cls: 'pill-done' },
    abandoned: { label: t('abandoned'), cls: 'pill-upcoming' },
    no_result: { label: t('noResult'), cls: 'pill-upcoming' },
  };
  const s = map[status];
  return <span className={`pill ${s.cls}`}>{status === 'live' && <span className="dot red" />}{s.label}</span>;
}

export function BallChip({ value }: { value: string }) {
  const v = value.toUpperCase().trim();
  const isBoundary = v === '4' || v === '6';
  // Wicket labels include B (bowled), C (caught), RO, LBW, ST, HW, RH, Ret, W
  // with optional "+runs" for runs completed on the wicket ball.
  const isWicket = /^(W|B|C|RO|RH|RET|HW|ST|LBW)(\+|$)/.test(v);
  const isExtra = v.startsWith('WD') || v.startsWith('NB') || /^B\d/.test(v) || /^LB\d/.test(v);
  const cls = isWicket ? 'ball wicket' : isBoundary ? `ball ${v === '6' ? 'six' : 'four'}` : isExtra ? 'ball extra' : 'ball';
  return <span className={cls}>{value}</span>;
}

const CREST_COLORS = ['#0F5C4A', '#1D4E7A', '#7C3A52', '#7A4B12', '#433874', '#245B45', '#31546B', '#6B3F2A'];

export function TeamCrest({ name, shortName, id, size = '' }: { name?: string; shortName?: string; id?: string; size?: 'sm' | 'lg' | '' }) {
  const label = (shortName || name || '?').trim();
  const letters = label.replace(/[^\p{L}\p{N}]/gu, '');
  const initials = (letters.slice(0, 2) || label.slice(0, 2) || '?').toUpperCase();
  let hash = 0;
  for (const ch of `${id || ''}${label}`) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const color = CREST_COLORS[hash % CREST_COLORS.length];
  return <span className={`crest ${size}`.trim()} style={{ background: color }} aria-hidden="true">{initials}</span>;
}

export function oversText(oversCompleted: number, ballsInOver: number, limit?: number) {
  return `${oversCompleted}.${ballsInOver}${limit ? ` / ${limit}` : ''} ov`;
}

export function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Toast events let any action surface feedback without wiring state through every page. */
export function notify(message: 'copied' | 'shared' | 'theme') {
  window.dispatchEvent(new CustomEvent('cricket:notify', { detail: message }));
}

export function shareWhatsApp(text: string) {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
  notify('shared');
}

export async function copyText(text: string): Promise<boolean> {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      ok = document.execCommand('copy');
      el.remove();
    } catch { ok = false; }
  }
  if (ok) notify('copied');
  return ok;
}
