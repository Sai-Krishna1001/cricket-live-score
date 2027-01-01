import type { BallEvent, Lang } from './types';
import type { ResolvedRegion } from './commentary';

/** Ball movement that decides which clean cinema-style line fits the moment. */
export type BallMoment = 'four' | 'six' | 'wicket' | 'dot' | 'extra' | 'run';

export type CinemaDialogue = {
  /** Short, family-friendly line in the local language. */
  line: string;
  /** Optional film credit when the organiser adds an exact quote they want to use. */
  source?: string;
};

type DialogueBank = Record<Lang, Partial<Record<BallMoment, CinemaDialogue[]>>>;

/**
 * Starter bank of original, respectful cinema-flavoured lines (no profanity, no insults,
 * no invented cricket facts). To use exact movie dialogues your village loves, replace or
 * append entries here with `{ line: '...', source: 'Film (year)' }`; the source shows as a chip.
 */
export const CINEMA_DIALOGUES: Record<ResolvedRegion, DialogueBank> = {
  telangana: {
    te: {
      four: [
        { line: 'అదిరిపోయింది!' },
        { line: 'బాగుంది లే!' },
        { line: 'ఊరంతా సందడి!' },
      ],
      six: [
        { line: 'ఆకాశాన్నంటుతుందే!' },
        { line: 'అదిరిపోయింది!' },
        { line: 'శభాష్, ఇదేం షాట్!' },
      ],
      wicket: [
        { line: 'ఒక్క బంతిలో సీన్ మారిపోయింది!' },
        { line: 'ఊరంతా ఊపిరి ఆగిపోయింది!' },
        { line: 'ఇది మాత్రం ఊహించలేదు!' },
      ],
      dot: [
        { line: 'పరుగు రాలేదు, ఉత్కంఠ పెరిగింది!' },
        { line: 'బౌలర్ బిగుతుగా బౌల్ చేశాడు!' },
      ],
      extra: [
        { line: 'అంపైర్ చేయి ఎత్తాడు!' },
        { line: 'ఈ బంతికి సందడి పెరిగింది!' },
      ],
      run: [
        { line: 'చక్కగా పరుగులు పూర్తయ్యాయి!' },
        { line: 'ఓపికగా ఆడాడు!' },
      ],
    },
    en: {
      four: [{ line: 'Adiripoyindi! What a moment!' }, { line: 'Baagundhi le!' }, { line: 'The whole ground is cheering!' }],
      six: [{ line: 'Into the sky, adiripoyindi!' }, { line: 'Shabash! What a shot!' }, { line: 'Oorantha sandadi!' }],
      wicket: [{ line: 'The scene changes in one ball!' }, { line: 'Oorantha oopiri aagipoyindi!' }, { line: 'The whole ground holds its breath!' }],
      dot: [{ line: 'No run, but the tension builds!' }, { line: 'Tight bowling, well defended!' }],
      extra: [{ line: 'The umpire raises his finger!' }, { line: 'The crowd watches closely!' }],
      run: [{ line: 'Calm and steady!' }, { line: 'Nice and easy!' }],
    },
  },
  andhra: {
    te: {
      four: [
        { line: 'బాగుందే!' },
        { line: 'అద్భుతమే!' },
        { line: 'వావ్, చూడండి ఏం ఆడాడో!' },
      ],
      six: [
        { line: 'భలే కొట్టాడు!' },
        { line: 'గాల్లోకి ఎగిరింది, అద్భుతమే!' },
        { line: 'శభాష్!' },
      ],
      wicket: [
        { line: 'ఒక్క బంతిలో సీన్ మారిపోయింది!' },
        { line: 'ఊరంతా హోరెత్తింది!' },
        { line: 'ఇది మాత్రం ఊహించలేదు!' },
      ],
      dot: [
        { line: 'ఎంత ఓపికగా ఆడాడు!' },
        { line: 'పరుగు రాలేదు, ఉత్కంఠ మాత్రం పెరిగింది!' },
      ],
      extra: [
        { line: 'అంపైర్ సంకేతం ఇచ్చాడు!' },
        { line: 'ఈ బంతికి సందడి పెరిగింది!' },
      ],
      run: [
        { line: 'బాగుందే, పరుగులు పూర్తయ్యాయి!' },
        { line: 'చక్కగా ఆడాడు!' },
      ],
    },
    en: {
      four: [{ line: 'Baagunde! What a moment!' }, { line: 'Adbhutame!' }, { line: 'The whole ground is cheering!' }],
      six: [{ line: 'Bale! Over the ropes!' }, { line: 'Shabash! What a shot!' }, { line: 'Adbhutame!' }],
      wicket: [{ line: 'The scene changes in one ball!' }, { line: 'Oorantha hor ettindi!' }, { line: 'The whole ground holds its breath!' }],
      dot: [{ line: 'No run, but the tension builds!' }, { line: 'Tight bowling, well defended!' }],
      extra: [{ line: 'The umpire raises his finger!' }, { line: 'The crowd watches closely!' }],
      run: [{ line: 'Calm and steady!' }, { line: 'Nice and easy!' }],
    },
  },
  tamil: {
    te: {
      four: [{ line: 'శభాష్!' }, { line: 'అద్భుతం!' }, { line: 'ఊరంతా సందడి!' }],
      six: [{ line: 'ఆకాశాన్నంటింది, శభాష్!' }, { line: 'అద్భుతం!' }],
      wicket: [{ line: 'ఒక్క బంతిలో సీన్ మారిపోయింది!' }, { line: 'ఊరంతా ఊపిరి ఆగిపోయింది!' }],
      dot: [{ line: 'పరుగు రాలేదు, ఉత్కంఠ పెరిగింది!' }],
      extra: [{ line: 'అంపైర్ చేయి ఎత్తాడు!' }],
      run: [{ line: 'చక్కగా పరుగులు పూర్తయ్యాయి!' }],
    },
    en: {
      four: [{ line: 'Arumai! What a moment!' }, { line: 'Nalla adi!' }, { line: 'Shabash, anna!' }],
      six: [{ line: 'Arumai! Over the ropes!' }, { line: 'Nalla adi! Into the sky!' }, { line: 'Shabash, anna!' }],
      wicket: [{ line: 'The scene changes in one ball!' }, { line: 'The whole ground holds its breath!' }],
      dot: [{ line: 'No run, but the tension builds!' }, { line: 'Tight bowling, well defended!' }],
      extra: [{ line: 'The umpire raises his finger!' }, { line: 'The crowd watches closely!' }],
      run: [{ line: 'Calm and steady!' }, { line: 'Nice and easy!' }],
    },
  },
  neutral: {
    te: {
      four: [{ line: 'శభాష్!' }, { line: 'అద్భుతం!' }, { line: 'బాగుంది!' }],
      six: [{ line: 'శభాష్, గాల్లోకి ఎగిరింది!' }, { line: 'అద్భుతం!' }],
      wicket: [{ line: 'ఒక్క బంతిలో సీన్ మారిపోయింది!' }, { line: 'ఊరంతా ఊపిరి ఆగిపోయింది!' }],
      dot: [{ line: 'పరుగు రాలేదు, ఉత్కంఠ పెరిగింది!' }],
      extra: [{ line: 'అంపైర్ చేయి ఎత్తాడు!' }],
      run: [{ line: 'చక్కగా పరుగులు పూర్తయ్యాయి!' }],
    },
    en: {
      four: [{ line: 'Shabash! What a moment!' }, { line: 'The whole ground is cheering!' }],
      six: [{ line: 'Shabash! Over the ropes!' }, { line: 'What a moment!' }],
      wicket: [{ line: 'The scene changes in one ball!' }, { line: 'The whole ground holds its breath!' }],
      dot: [{ line: 'No run, but the tension builds!' }, { line: 'Tight bowling, well defended!' }],
      extra: [{ line: 'The umpire raises his finger!' }, { line: 'The crowd watches closely!' }],
      run: [{ line: 'Calm and steady!' }, { line: 'Nice and easy!' }],
    },
  },
};

/** Map the actual ball movement to the dialogue category. */
export function momentOf(ball: BallEvent): BallMoment {
  if (ball.wicket?.isWicket) return 'wicket';
  if (ball.type !== 'run') return 'extra';
  if (ball.totalRuns === 6) return 'six';
  if (ball.totalRuns === 4) return 'four';
  if (ball.totalRuns === 0) return 'dot';
  return 'run';
}

/** Deterministic pick so all viewers and both fallback/AI paths see the same local line for a ball. */
export function dialogueFor(ball: BallEvent, region: ResolvedRegion, lang: Lang): CinemaDialogue | null {
  const list = CINEMA_DIALOGUES[region][lang][momentOf(ball)] ?? [];
  if (!list.length) return null;
  const n = [...ball.id].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 11);
  return list[n % list.length];
}
