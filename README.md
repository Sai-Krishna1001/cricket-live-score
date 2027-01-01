# Cricket Live Score — Production Guide

Mobile-first live cricket scoring and scoreboard platform. Signed-in organizers can create tournaments and matches, get shareable links, and let scorers update ball-by-ball from their phones while thousands follow live without logging in.

Live demo: **https://cricket-live-score-1980d.web.app**

## What it supports
- **Sign in / create account** on its own page at `/signin`, then choose from the signed-in creation hub at `/new`:
  - **Create tournament** (`/new/tournament`): name, easy-to-share slug (`/t/your-link`), scorer PIN, overs, venues, points, teams/players, auto fixtures
  - **Create match** (`/new/match`): an individual match with its own `/t/<slug>` share link and two teams, OR add a fixture to a tournament you own
- **Owner login with email/password** works on any phone (recovery/portability); public viewers need no login
- **Public global home** (`/`) showing all Live, Upcoming, and Completed matches across every tournament and individual match — no login required; each shared `/t/<slug>` link shows that event's own page with its points table and view counts
- **Cricbuzz-style match page**: chase equation (target / need / balls / RRR), current over, recent balls, batting & bowling scorecards, extras, toss, result text, last-updated timestamp
- **Ball-by-ball scoring** with wide/no-ball, byes/leg byes, wicket types, run-out runs, consecutive-bowler block, maidens, mid-over target, undo, innings break & second-innings setup
- **Safety/ops**: public read only; owner-only tournament/admin writes; scorer access granted and revoked only by the admin via `scorerInvites`, plus a PIN-bound per-tab scorer session tied to the invited email; single active scorer lock, masked PINs with 5-attempt/10-minute lockout, throttled public writes, offline retry queue, manual result/revision + audit log, typed `RESET` confirmation
- **Mobile-first UI** (360–430px base): stadium-dark live hero, thumb-zone fixed scorer pad (`0–6` + Undo), collapsible extras/wicket panels, large touch targets, safe-area padding, skeleton loading, compact header menu (no scorer/admin tabs shown to public viewers)
- **English + తెలుగు** UI (missing Telugu strings fall back to English)
- **WhatsApp sharing** of tournament and match links
- **My tournaments & matches** (`/mine`, signed-in): lists only the events created by that account, with direct links to their dashboard, setup wizard, and public page. Other accounts' matches and tournaments can be watched but never edited.
- Regression checks: `pnpm test` (36 scoring/cricket rules + 13 helper/rules/access checks)

## Who can score or administer
Public viewers see all live, upcoming, and completed scores with **no login** and have **no scoring or admin access**. An organizer can update only the tournaments and individual matches they created with their own account, never another account's events (`/mine` lists only your own). Both scorer and admin pages require email/password sign-in:
- **Owner/admin**: the signed-in `ownerUid`/`ownerEmail` of a tournament created at `/new`. For the seeded legacy demo (`tournaments/default`), only `ksai58247@gmail.com` is admin (`DEMO_OWNER_EMAIL`).
- **Scorer**: an account explicitly invited by the admin in `/admin` → **Scorer access** (`tournaments/{slug}/scorerInvites/{email}` with `active: true`), who then enters the match PIN at `/score/<id>`. The tab's scorer session is bound to the email, slug, match, and current PIN. Revoking the invite (or rotating the PIN) immediately invalidates active scorer tabs.
- Legacy demo PINs `1234` (scorer) and `9999` (admin) are **no longer public write credentials**; the admin dashboard can reveal match PINs to invited scorers.

## One-time Firebase setup (required for multi-user production)
1. Firebase Console → **Authentication → Sign-in method → Email/Password → Enable**.
   (Identity Platform config is not enabled yet on the current project; this one click is required before `/new` account creation works.)
2. Firebase Console → **Firestore Database** (already created in `asia-south1`).
3. Deploy the hardened rules: `pnpm exec firebase deploy --only firestore:rules --project cricket-live-score-1980d`
4. Deploy the app: `pnpm build && pnpm run deploy`

`.env.local` holds `VITE_FIREBASE_*` values (baked into the bundle at build time — redeploy after changing them).

## URL formats
| Purpose | Legacy demo | Custom tournament |
|---|---|---|
| Global home (all matches) | `/` | `/` |
| Event home | `/t/default` | `/t/<slug>` |
| Match | `/m/<id>` | `/t/<slug>/m/<id>` |
| Scorer login | `/score/<id>` | `/t/<slug>/score/<id>` |
| Admin login | `/admin` | `/t/<slug>/admin` |
| Setup wizard | `/admin/setup` | `/t/<slug>/admin/setup` |
| Sign in / create account | `/signin` | `/signin` |
| My tournaments & matches | `/mine` | `/mine` |
| Create hub | `/new` | `/new` |
| Create tournament | `/new/tournament` | `/new/tournament` |
| Create match | `/new/match` | `/new/match` |

Sign-in never shares a page with creation forms. Creation links appear only in the menu of a signed-in account; direct visits to `/new`, `/new/tournament`, or `/new/match` while signed out redirect to `/signin` and return to the requested page after signing in. Firestore rules independently require `ownerUid == request.auth.uid` for new tournaments, owner access for adding fixtures, and owner-only writes for editing any event's settings. The legacy `tournaments/default` demo document remains public-read so existing shared links keep working, but is administered only by `DEMO_OWNER_EMAIL` and uses admin-issued scorer invites. New tournaments and matches are owned by the signed-in email account and protected by Firestore rules.

## Scaling to ~10,000 concurrent viewers
The app is designed to avoid "one Firestore read per viewer per ball":
- Ball-by-ball state lives in `tournaments/{slug}/states/{matchId}` and is subscribed to only on match/scorer/admin pages.
- Public event pages read a small `tournaments/{slug}` metadata document containing a **throttled** live score summary (at most one public write per 2.5 seconds), final results, and points.
- The global all-matches home reads only the lightweight `feed/{slug}` projection (no PINs or player lists) so thousands of viewers see every live, upcoming, and completed match efficiently.
- Writes are coalesced locally and flushed via a single batched commit; if offline or denied, writes stay queued and retry when back online.
- Views are recorded once per browser session into an aggregate-only `tournaments/{slug}/analytics/overview` counter (no personal data).
- Firebase Hosting static assets are served from the global CDN.

**Cost note:** ~10,000 simultaneous realtime viewers is well beyond the Firebase Spark (free) plan's Firestore read quota. Use the **Blaze plan** with billing alerts for events of that size; a 2.5s score cadence with ~10K home viewers uses roughly `10,000 × (3600/2.5) ≈ 14.4M` document reads per hour. Match-page viewers subscribe to their match's state document directly.

## Firestore data model & rules
- `tournaments/{slug}` — public metadata, teams, players, matches, points, throttled `live` summary, `results` map (public read; owner writes settings, owner or invited scorer writes score projections only)
- `tournaments/{slug}/states/{matchId}` — full ball-by-ball `MatchState` (public read, admin or invited scorer write)
- `tournaments/{slug}/locks/{matchId}` — single active scorer lease (admin or invited scorer write, 30s stale timeout)
- `tournaments/{slug}/scorerInvites/{email}` — admin-created scorer invitations (readable by admin or the invited email; writable only by admin)
- `tournaments/{slug}/analytics/overview` — aggregate view counters only
- `feed/{slug}` — small public projection of match titles, teams, live scores and results for the all-matches home (public read; writable only by that event's owner or admin-invited scorer)

`firestore.rules` enforces: public read; create only for your own `ownerUid`; tournament settings/owner identity/PIN changes only for the owner; `scorerInvites` only for `canAdmin(slug)`; score/lock/feed writes only for `canAdmin(slug) || invitedScorer(slug)`, where `invitedScorer` checks an active invite whose `email` matches the signed-in email; analytics aggregate-only; all other paths deny by default.

## AI ball-by-ball commentary (Ollama) — `feat/ollama-ball-commentary`
Additive feature on its own branch; no changes to scoring rules, Firestore paths, or `main` behaviour.

**Why this design:** Ollama runs on the **scorer's device**, not on every viewer's phone. On each ball, the scorer console immediately saves a deterministic, offline-safe line onto `ballEvents[].commentary`, then upgrades that same ball with a one-sentence Ollama line (`commentaryAi: true`). Because commentary travels inside the existing `tournaments/{slug}/states/{matchId}` document, thousands of viewers read the exact same commentary with **zero Ollama setup** and no extra Firestore collections or rules. Scoring never waits on the LLM (6s timeout, serialized queue, graceful fallback).

**Run locally:**
```bash
ollama pull llama3.1:8b
OLLAMA_ORIGINS='*' ollama serve   # allow the Vite dev origin to call the local API
pnpm dev
```
Open the scorer console, score a ball, then open the public match page — the commentary feed appears above the scorecards. Use **Ball-by-ball commentary → Commentary settings** to toggle AI, or change the Ollama URL/model without rebuilding (`localStorage: pcl_commentary_v1`). Build-time defaults come from `VITE_OLLAMA_URL` / `VITE_OLLAMA_MODEL` (see `.env.example`).

**Quality benchmark** — 19 realistic ball cases (`pnpm test:commentary`, Apple Silicon CPU, guardrails enabled):

| Model | English | Telugu | Warm latency | Recommendation |
|---|---|---|---|---|
| `llama3.2` (3B) | 9/9 factual, 6–8/9 AI lines | 10/10 factual, 0/10 AI (all clean fallback) | ~0.68 s | Fastest for English |
| `llama3.1:8b` (8B) | 9/9 factual, **9/9 AI lines** | 10/10 factual, 1/10 AI (clean fallback) | ~1.2 s EN / ~2.7 s TE | Default — best English writing |

Sample 8B English lines: `SIX! Ravi smashes it over the fence for a maximum.` · `WICKET! Kumar run out. Kumar's attempt to make his ground falls short.` · `Wide! A wide delivery from Suresh is called by the umpire.`

Both models still occasionally invent shot texture (`edges it to the slips`) and are weak in Telugu, so the deterministic headline + output guardrail always keeps names, runs, and wicket facts exact; suspect clauses are replaced with the clean offline line. First request after starting Ollama loads the model (~5–8 s) and safely falls back to that instant line.

### Local voice — village location, native words, family-friendly only
Commentary automatically reads `tournament.village`, `match.venue`, and the tournament name to pick a **local voice** (override in **Commentary settings → Local voice**):

| Detected place | Voice | Clean native cheer words on 4 / 6 / wicket |
|---|---|---|
| Warangal, Hyderabad, Karimnagar, Khammam… | Telangana | `అదిరిపోయింది!` · `బాగుంది లే!` · `శభాష్!` · `ఊరంతా సందడి!` · `Shabash!` |
| Vijayawada, Guntur, Visakhapatnam, Tirupati… | Andhra | `బాగుందే!` · `అద్భుతమే!` · `శభాష్!` · `వావ్!` · `Shabash!` |
| Chennai, Madurai, Coimbatore, Salem… | Tamil Nadu | `శభాష్!` · `అద్భుతం!` · `Shabash!` |
| Anything else | Village broadcast | `శభాష్!` · `అద్భుతం!` · `Shabash!` |

Examples actually produced by `pnpm test:commentary`:
- Telangana / English: `FOUR! Ravi pierces the gap and races to the boundary! What a moment!` · `SIX! Ravi launches Suresh over the ropes — magnificent! Shabash!`
- Telangana / Telugu: `ఫోర్! Ravi గ్యాప్‍లోకి ఆడి బౌండరీ కొట్టాడు! బాగుంది లే!` · `వికెట్! Suresh Raviని బౌల్డ్ చేశాడు — స్టంప్స్ ఎగిరాయి! ఊరంతా సందడి!`
- Andhra / Telugu: `ఫోర్! Ravi గ్యాప్‍లోకి ఆడి బౌండరీ కొట్టాడు! అద్భుతమే!` · `రన్ అవుట్! Kumar కొంచెం తడబడ్డాడు — ఫీల్డింగ్ బాగుంది. బాగుందే!`
- Andhra / English: `SIX! Ravi's massive six sends the Vijayawada crowd into raptures! Shabash!`

**Respect guard:** the prompt asks for a warm village announcer and explicitly forbids bad words, abuse, insults, teasing, and caste/religion/community remarks. `hasBadWords()` rejects any generated clause containing profanity or unkind language in English, Telugu, or Tamil and falls back to the clean local line. Telugu AI is **off by default** (general-purpose local models garble Telugu); enable *Try AI for Telugu* only with a Telugu-capable model. The offline guard checks region detection and bad-word rejection even without Ollama running:
```bash
REGION=andhra LOCATION='Vijayawada Ground' OLLAMA_MODEL=llama3.1:8b pnpm test:commentary
LANG=te REGION=telangana LOCATION='Warangal, Telangana' OLLAMA_MODEL=llama3.1:8b pnpm test:commentary
TELUGU_AI=1 LANG=te OLLAMA_MODEL=llama3.1:8b pnpm test:commentary
```

**Deployed app:** Browsers cannot call `http://localhost:11434` from an HTTPS Firebase Hosting origin. Point `VITE_OLLAMA_URL` (or the in-app setting) at an HTTPS proxy/Cloud Function or a tunnel to your Ollama host, and allow that origin in `OLLAMA_ORIGINS`. If Ollama is unreachable, the app keeps showing the saved/classic lines with no errors.

## Local development
```bash
pnpm install
pnpm dev
pnpm test
pnpm build
pnpm lint
```
Without Firebase env vars, the app runs in LocalStorage demo mode (cross-tab sync only).

## Project structure
- `src/pages/` — AllMatches, Home, MatchLive, SignInPage, MyEvents, CreateHub, CreateTournament, CreateMatch, Scorer*, Admin*, MatchSetup
- `src/lib/feed.ts` — lightweight public all-matches projection
- `src/lib/store.tsx` — split realtime data model, throttled writes, offline queue, analytics
- `src/lib/scoring.ts` — Cricbuzz-style ball-by-ball engine, manual results & audit
- `src/lib/cricket.ts` — points/NRR/result text
- `src/lib/auth.tsx` — Firebase Auth owner login
- `src/lib/scoringLock.ts` — single active scorer lease
- `src/lib/scorerSession.ts` — PIN + email-bound per-tab scorer authorization
- `src/lib/rateLimit.ts` — PIN attempt lockout
- `src/lib/i18n.tsx` — EN/TE strings
- `firestore.rules` — owner-only production rules
- `design/PAGE-DESIGN.md`, `../figma-handoff/` — design specs and mobile artboards
