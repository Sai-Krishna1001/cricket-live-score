import { useI18n } from '../lib/i18n';

export const NEW_PLAYER = '__new__';

export type PlayerOption = {
  id: string;
  name: string;
  figures?: string;
};

type Props = {
  label: string;
  value: string;
  typed: string;
  onSelect: (id: string) => void;
  onTyped: (value: string) => void;
  options: PlayerOption[];
  placeholder?: string;
  id?: string;
};

/** Fast player replacement picker: tap a suggested chip, choose from roster, or type a new name. */
export function PlayerPicker({ label, value, typed, onSelect, onTyped, options, placeholder, id }: Props) {
  const { t } = useI18n();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {options.length > 0 && (
        <div className="chip-row" role="group" aria-label={label}>
          {options.slice(0, 6).map(o => (
            <button
              key={o.id}
              type="button"
              className={`chip ${value === o.id ? 'active' : ''}`}
              onClick={() => onSelect(o.id)}
            >
              <span>{o.name}</span>
              {o.figures && <span className="chip-fig">{o.figures}</span>}
            </button>
          ))}
        </div>
      )}
      <select id={id} value={value} onChange={e => onSelect(e.target.value)}>
        <option value="">{placeholder ?? t('selectPlayer')}</option>
        {options.map(o => <option key={o.id} value={o.id}>{o.name}{o.figures ? ` · ${o.figures}` : ''}</option>)}
        <option value={NEW_PLAYER}>{t('typeNewName')}</option>
      </select>
      {value === NEW_PLAYER && (
        <input value={typed} onChange={e => onTyped(e.target.value)} placeholder={t('typeNewName')} autoComplete="off" />
      )}
    </div>
  );
}
