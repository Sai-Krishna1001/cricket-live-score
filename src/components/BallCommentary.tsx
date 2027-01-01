import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../lib/i18n';
import {
  COMMENTARY_EVENT, COMMENTARY_REGIONS, describeBallOnly, getCommentaryConfig,
  regionLabel, resolveRegion, saveCommentaryConfig,
  type CommentaryConfig, type CommentaryRegion,
} from '../lib/commentary';
import { dialogueFor } from '../lib/dialogues';
import type { BallEvent, Lang, MatchState } from '../lib/types';
import { BallChip } from './ScoreBits';
import { Icon } from './Icon';

type Props = {
  state: MatchState;
  location?: string;
  limit?: number;
  compact?: boolean;
  onRegenerate?: (ball: BallEvent, lang: Lang) => void;
};

function overLabels(state: MatchState): Map<string, string> {
  const map = new Map<string, string>();
  let legal = 0;
  for (const b of state.ballEvents ?? []) {
    if (b.innings !== state.innings) continue;
    const over = Math.floor(legal / 6);
    const ball = (legal % 6) + 1;
    map.set(b.id, `${over}.${ball}${b.legalBall ? '' : ` · ${b.label}`}`);
    if (b.legalBall) legal += 1;
  }
  return map;
}

function toneOf(ball: BallEvent) {
  if (ball.wicket?.isWicket) return 'is-wicket';
  if (ball.totalRuns === 4 || ball.totalRuns === 6) return 'is-boundary';
  if (ball.type !== 'run') return 'is-extra';
  return '';
}

export function BallCommentary({ state, location = '', limit = 18, compact = false, onRegenerate }: Props) {
  const { t, lang } = useI18n();
  const [config, setConfig] = useState<CommentaryConfig>(() => getCommentaryConfig());
  const region = resolveRegion(config.region, location);

  useEffect(() => {
    const on = () => setConfig(getCommentaryConfig());
    window.addEventListener(COMMENTARY_EVENT, on);
    return () => window.removeEventListener(COMMENTARY_EVENT, on);
  }, []);

  const labels = useMemo(() => overLabels(state), [state]);
  const balls = useMemo(() => {
    const list = (state.ballEvents ?? []).filter(b => b.innings === state.innings);
    return list.slice(-limit).reverse();
  }, [state.ballEvents, state.innings, limit]);

  return (
    <section className={`card commentary-card stack${compact ? ' compact' : ''}`} style={{ gap: 10 }}>
      <div className="between">
        <h2 className="section-title row" style={{ gap: 8 }}>
          <span className="commentary-icon"><Icon name="ball" size={16} /></span>
          {t('commentary')}
        </h2>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <span className="commentary-badge local" title={t('commentaryCleanHint')}>
            {config.cinema ? t('commentaryCinema') : regionLabel(region, lang)} · {t('commentaryClean')}
          </span>
          <span className={`commentary-badge${config.enabled ? ' ai' : ''}`}>
            <span className="dot" /> {config.enabled ? t('commentaryAi') : t('commentaryClassic')}
          </span>
        </div>
      </div>

      <details className="commentary-config">
        <summary className="tiny">{t('commentarySettings')}</summary>
        <div className="commentary-config-body stack" style={{ gap: 10 }}>
          <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={config.cinema}
              onChange={e => setConfig(saveCommentaryConfig({ cinema: e.target.checked }))}
            />
            <span>{t('commentaryCinemaEnable')}</span>
          </label>
          <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={e => setConfig(saveCommentaryConfig({ enabled: e.target.checked }))}
            />
            <span>{t('commentaryEnable')}</span>
          </label>
          <div className="field">
            <label htmlFor="ollama-region">{t('commentaryRegion')}</label>
            <select
              id="ollama-region"
              value={config.region}
              onChange={e => setConfig(saveCommentaryConfig({ region: e.target.value as CommentaryRegion }))}
            >
              {COMMENTARY_REGIONS.map(r => (
                <option key={r} value={r}>
                  {r === 'auto' ? `${t('commentaryRegionAuto')} · ${regionLabel(resolveRegion('auto', location), lang)}` : regionLabel(r, lang)}
                </option>
              ))}
            </select>
            <div className="tiny muted">{t('commentaryRegionHint')} {location || '—'}</div>
          </div>
          <div className="field">
            <label htmlFor="ollama-url">{t('commentaryEndpoint')}</label>
            <input
              id="ollama-url"
              value={config.url}
              onChange={e => setConfig(saveCommentaryConfig({ url: e.target.value }))}
              placeholder="http://localhost:11434"
            />
          </div>
          <div className="field">
            <label htmlFor="ollama-model">{t('commentaryModel')}</label>
            <input
              id="ollama-model"
              value={config.model}
              onChange={e => setConfig(saveCommentaryConfig({ model: e.target.value }))}
              placeholder="llama3.1:8b"
            />
          </div>
          <div className="tiny muted">{t('commentaryHint')}</div>
        </div>
      </details>

      {balls.length === 0 ? (
        <div className="tiny muted">{t('commentaryEmpty')}</div>
      ) : (
        <ol className="commentary-list">
          {balls.map((ball, i) => {
            const tone = toneOf(ball);
            const text = ball.commentary || describeBallOnly(ball, lang);
            const source = config.cinema ? dialogueFor(ball, region, lang)?.source : undefined;
            return (
              <li key={ball.id} className={`commentary-item ${tone}${i === 0 ? ' latest' : ''}`}>
                <div className="commentary-rail">
                  <span className="commentary-over mono">{labels.get(ball.id) ?? ''}</span>
                  <BallChip value={ball.label} />
                </div>
                <div className="commentary-body">
                  <div className="between" style={{ alignItems: 'center', gap: 6 }}>
                    <div className="row" style={{ gap: 6 }}>
                      {ball.commentaryAi && <span className="commentary-tag">{t('commentaryAi')}</span>}
                      {source && <span className="commentary-tag cinema">{source}</span>}
                      {ball.totalRuns > 0 && <span className="commentary-runs mono">+{ball.totalRuns}</span>}
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="tiny muted mono">{new Date(ball.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
                      {onRegenerate && i < 3 && (
                        <button
                          type="button"
                          className="commentary-retry"
                          title={t('commentaryRegenerate')}
                          aria-label={t('commentaryRegenerate')}
                          onClick={() => onRegenerate(ball, lang)}
                        >
                          <Icon name="refresh" size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="commentary-text">{text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
