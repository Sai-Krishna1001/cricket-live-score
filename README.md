# Pongal Cricket Live

Mobile-first web app for live cricket scores during a village Pongal tournament.

## What it supports
- Guided admin setup wizard: tournament details, teams, player dropdowns, match count, overs, schedule
- Ball-by-ball scoring from scorer phones (PIN-gated), with player dropdowns
- Public live score page with instant updates (no refresh)
- English + Telugu UI toggle (`EN | తెలుగు`)
- One-ground schedule, live/upcoming/completed matches
- Toss, 2nd-innings chase, automatic results
- Cricbuzz-style scoring rules: wide/no-ball extras, byes/leg byes, wicket types, run-out runs, mid-over target, all-out, no consecutive bowlers, maidens
- Admin manual results: No Result, Abandoned, Tie, Walkover, declared winner, revised overs/target with audit log
- Automatic points table + NRR (win 2 / tie-NR 1 / loss 0; tie-break points → NRR → wins)
- WhatsApp share link/message
- Scoring/NRR regression checks: `pnpm test`

## Tech
- Vite + React + TypeScript
- Firebase Firestore (optional, for real multi-phone live sync)
- LocalStorage demo mode (works without Firebase, cross-tab only)

## Run locally
```bash
pnpm install
pnpm dev
```

## Demo access
- Scorer PIN: `1234`
- Admin PIN: `9999`

## Set up a tournament (admin)
1. Open `/admin`, enter admin PIN `9999`, then open **Edit tournament setup**.
2. **Details** — name (EN/TE), village, dates, default overs, venue, scorer PIN, points.
3. **Teams & Players** — add teams, then select a team and paste player names (one per line or comma-separated).
4. **Matches** — choose match count, first match time and gap; fixtures are generated automatically and can be edited individually.
5. **Review** — check everything, then **Save setup**. All viewers and scorers update instantly.

You can return to `/admin/setup` anytime to edit. Existing match scores are kept for matches you leave in the schedule.

Direct link: `https://cricket-live-score-1980d.web.app/admin/setup`

## Enable real-time sync (Firebase)
1. Create a Firebase project.
2. Create a Firestore database.
3. Copy `.env.example` to `.env.local` and fill values:

```bash
cp .env.example .env.local
```

Required env vars:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

4. Start app (`pnpm dev`). When Firebase env vars are present, the app subscribes to Firestore document:
   - `tournaments/default`

All clients reading/writing this document see updates in real time.

## Firestore rules (starter)
For a quick village tournament MVP, you can start simple, then harden.

> Important: do not use open rules for long-term production.

Starter (public read, authenticated write) example:
```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /tournaments/{docId} {
      allow read: if true;
      allow write: if request.auth != null;
    }
  }
}
```

For no-auth MVP (fastest), you can temporarily allow writes but add app-level PINs and change rules after tournament:
```txt
allow read, write: if true;
```

## Live app
Hosted on Firebase Hosting: **https://cricket-live-score-1980d.web.app**

Share a match directly, for example: `https://cricket-live-score-1980d.web.app/m/m1`
Scorers use: `https://cricket-live-score-1980d.web.app/score/m1`

## Deploy (free)
### Vercel
- Import the GitHub repo in Vercel
- Framework: Vite
- Build: `pnpm build`
- Output: `dist`
- Add Firebase env vars in Vercel project settings

### Firebase Hosting
Config is committed in `firebase.json` and `.firebaserc`. Deploy with:

```bash
pnpm install
pnpm build
pnpm deploy   # firebase deploy --only hosting --project cricket-live-score-1980d
```

Login once with `pnpm exec firebase login`. Env vars are baked in at build time, so a
redeploy is required after changing `VITE_FIREBASE_*` values.

## Project structure
- `src/pages/` - route pages (Home, MatchLive, Scorer, Admin, `AdminSetup` wizard)
- `src/lib/store.tsx` - app state + Firestore realtime sync/local fallback
- `src/lib/cricket.ts` - points/NRR calculations
- `src/lib/i18n.tsx` - EN/TE strings
- `src/data/seed.ts` - demo tournament data
- `design/PAGE-DESIGN.md` - page design spec

## Next hardening steps
- Multi-tournament creator ownership with Firebase Auth (email login/recovery) and owner-only writes
- Home tabs (Live / Upcoming / Completed) and match-specific share cards
- Idempotent ball-event writes (transaction/cloud function) and offline scoring queue
- Single active scorer/session conflict control
- View-count analytics and optional result poster
