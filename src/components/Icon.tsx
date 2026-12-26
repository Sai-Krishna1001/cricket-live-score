type IconName =
  | 'ball' | 'menu' | 'share' | 'back' | 'home' | 'score' | 'admin' | 'plus'
  | 'copy' | 'refresh' | 'arrow' | 'sun' | 'moon' | 'auto' | 'check' | 'close';

const paths: Record<IconName, string> = {
  ball: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 0c2.5 2.4 4 5.4 4 10s-1.5 7.6-4 10m0-20C9.5 4.4 8 7.4 8 12s1.5 7.6 4 10M2.5 9h19M2.5 15h19',
  menu: 'M4 7h16M4 12h16M4 17h16',
  share: 'M12 16V3m0 0L7.5 7.5M12 3l4.5 4.5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  back: 'M15 5l-7 7 7 7',
  home: 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9Z',
  score: 'M4 5h16v14H4zM8 9h2m4 0h2M8 13h2m4 0h2',
  admin: 'M12 3l8 4v5c0 5-3.5 8.2-8 9-4.5-.8-8-4-8-9V7l8-4Zm-3 9 2 2 4-4',
  plus: 'M12 5v14M5 12h14',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  refresh: 'M20 11a8 8 0 1 0-2.3 6M20 4v7h-7',
  arrow: 'M5 12h14m0 0-5.5-5.5M19 12l-5.5 5.5',
  sun: 'M12 4V2m0 20v-2M4.9 4.9 3.5 3.5m17 17-1.4-1.4M4 12H2m20 0h-2M4.9 19.1 3.5 20.5m17-17-1.4 1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  auto: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 0v20M4 8h16M4 16h16',
  check: 'M5 12.5 9.5 17 19 7',
  close: 'M6 6l12 12M18 6 6 18',
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
