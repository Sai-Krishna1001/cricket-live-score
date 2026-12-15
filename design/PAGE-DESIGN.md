# Pongal Cricket Live - Page Design (v2)

## Confirmed decisions
- **Scoring:** Ball-by-ball (every ball recorded; instant live feel).
- **Player names:** Included (batsmen + bowler shown; scorer selects striker/non-striker/bowler).
- **Ground:** One ground only (one schedule, only one match LIVE at a time).
- **Language:** Bilingual **English + Telugu** (toggle on every page).
- **Points table:** **Automatic** (calculated from completed matches, including NRR).
- **Delivery:** Web link + WhatsApp sharing.
- **Hosting:** Free cloud hosting (realtime DB + static/web hosting).
- **Score entry:** Trusted scorers on phones (PIN-gated).

## Design goals
- Anyone in the village can open one link and understand the score in 2 seconds.
- Scorer can record a ball in 1 tap on a budget Android phone.
- Works on slow mobile data; recovers cleanly from disconnects.
- Readable in outdoor sunlight (high contrast, large type).

## Global UX rules
- **Mobile-first:** 360-430px primary; responsive to desktop.
- **Bilingual toggle:** `EN | తెలుగు` pill in header. Preference saved in localStorage. Default: English.
- **Language coverage:** all navigation, buttons, status labels, and key match terms are translated. Player/team names remain as entered.
- **Live indicators:** `LIVE / ప్రత్యక్షం` badge, green/amber/red connection dot, `Updated 5s ago / 5 సెకన్ల క్రితం అప్డేట్`.
- **No refresh:** public match/home pages subscribe to realtime match state.
- **Share-first:** WhatsApp share visible on Home and Match pages.
- **Scorer resilience:** `Synced / Syncing / Offline - queued (n)` indicator; offline actions queue and auto-sync.
- **Safe scoring:** Undo last ball; confirm destructive actions (wicket/end innings/end match).
- **One-ground rule:** only one match can be `LIVE`. Starting a match prompts to end/move current live match.

## Language / copy reference (key labels)

| English | Telugu |
|---|---|
| Live | ప్రత్యక్షం |
| Upcoming | రాబోయే మ్యాచ్ |
| Completed | పూర్తయింది |
| Innings Break | ఇన్నింగ్స్ విరామం |
| Score | స్కోరు |
| Overs | ఓవర్లు |
| Wickets | వికెట్లు |
| Runs | పరుగులు |
| Balls | బంతులు |
| Run Rate | రన్ రేట్ |
| Target | లక్ష్యం |
| Need | కావాలి |
| This over | ఈ ఓవర్ |
| Batsman | బ్యాటర్ |
| Bowler | బౌలర్ |
| Points Table | పాయింట్ల పట్టిక |
| Share | షేర్ |
| Watch Live | లైవ్ చూడండి |
| Scorer | స్కోరర్ |
| Admin | అడ్మిన్ |
| Undo | వెనక్కి |
| Sync / Synced | సింక్ / సింక్ అయింది |
| Offline | ఆఫ్‌లైన్ |
| End Innings | ఇన్నింగ్స్ ముగించు |
| End Match | మ్యాచ్ ముగించు |
| Wide / No Ball / Bye / Leg Bye | వైడ్ / నో బాల్ / బై / లెగ్ బై |
| Wicket | వికెట్ |

> Note: Telugu copy should be quickly reviewed by a native speaker before tournament day.

## Site map

| Route | Page | Audience | Purpose |
|---|---|---|---|
| `/` | Home / Tournament | Public | Live-now score, schedule, results, points table, share |
| `/m/:id` | Match Live Score | Public | Main shared link; full live scoreboard |
| `/score` | Scorer PIN entry | Scorer | PIN gate |
| `/score/:id` | Scorer Console | Scorer (PIN) | Ball-by-ball scoring with player tracking |
| `/score/:id/setup` | Match Setup (scorer) | Scorer (PIN) | Select opening batsmen/bowler before scoring |
| `/admin` | Admin PIN entry | Admin | Admin gate |
| `/admin/dashboard` | Admin Dashboard | Admin (PIN) | Teams/players, fixtures, points, corrections, share/QR |

(Scorecard can be a section/tab on `/m/:id` in MVP; separate route optional later.)

---

## 1) Home / Tournament (`/`)
**Goal:** one link for the whole village. Shows what's happening now.

### Layout
1. **Header**
   - Left: tournament name `Pongal Cup 2026 / పొంగల్ కప్ 2026` (admin editable)
   - Subtext: village name + dates
   - Right: `EN | తెలుగు` toggle
   - Action: `Share / షేర్` (WhatsApp)

2. **Live Now hero card (shown when a match is LIVE)**
   - Top row: `LIVE / ప్రత్యక్షం` red badge + `Ground 1 / గ్రౌండ్ 1` + connection dot
   - Teams: `Team A vs Team B`
   - Main score (batting team, large): `Team A  86/2  (9.3 ov)`
   - Bowler/batsmen mini line (if available): `Ravi* 24(18) | Kumar 12(10) • Suresh 3.3-0-28-1`
   - Chase line (2nd innings): `Target 121 • Need 35 from 27 balls / లక్ష్యం 121 • 27 బంతుల్లో 35 కావాలి`
   - This-over strip: last 6 ball chips (`1 4 W 0 2 1`)
   - Footer: `Updated 5s ago` + `Watch Live / లైవ్ చూడండి` button + `WhatsApp` button

3. **Next match (when no live match)**
   - "Next match / తదుపరి మ్యాచ్" card with teams, start time, overs.

4. **Schedule / Fixtures (one ground, ordered list)**
   - Match cards in time order:
     - Match #, time
     - `Team A vs Team B`
     - Format: `10 overs / 10 ఓవర్లు`
     - Status pill: Upcoming / Live / Completed
   - Tap card -> `/m/:id`
   - Only one card can show LIVE.

5. **Recent results**
   - Completed cards: final scores + result
   - Example: `Team A 121/6 (10) beat Team B 118/9 (10) by 3 runs`
   - Telugu result line also shown when Telugu selected.

6. **Points table (automatic)**
   - Title: `Points Table / పాయింట్ల పట్టిక`
   - Columns: `#  Team  P  W  L  T/NR  NRR  Pts`
   - Sorted by: Points desc, then NRR desc.
   - NRR shown to 3 decimals (e.g., `+1.250`).
   - Tap team row -> highlights team matches (optional; MVP just table).
   - Small note: `Auto-calculated / ఆటోమేటిక్‌గా లెక్కించబడింది`

7. **Footer**
   - "Share this link in village WhatsApp group"
   - Small admin link

### States
- Empty: "Tournament not set up yet" (visible to public), admin setup hint.
- No live match: show next match prominently.
- Tournament finished: show champion / final result banner.

---

## 2) Match Live Score (`/m/:id`)
**Goal:** the WhatsApp-shared link. Instant, clear, trustworthy.

### Layout
1. **Top bar**
   - Back to home
   - Match title: `Match 3: Team A vs Team B`
   - `EN | తెలుగు` toggle
   - `Share / షేర్` WhatsApp button

2. **Main scoreboard card**
   - Status badge: `LIVE / UPCOMING / INNINGS BREAK / COMPLETED`
   - Meta: `Pongal Cup • Ground 1 • 10 overs`
   - Team score rows:
     - Batting team (highlighted): `Team A *  86/2  (9.3/10 ov)`
     - Bowling team: `Team B     120/7 (10 ov)` or `Yet to bat / ఇంకా బ్యాటింగ్ చేయలేదు`
   - Context line (by state):
     - 1st innings: `CRR 8.90 / రన్ రేట్ 8.90`
     - 2nd innings: `Target 121 | Need 35 from 27 | RRR 7.78`
     - Innings break: `Team A scored 120/7. Team B innings starting soon.`
     - Completed: result headline `Team A won by 4 wickets / Team A 4 వికెట్లతో గెలిచింది`

3. **Current players (ball-by-ball, names included)**
   - **Batting**
     - `Ravi *  24 (18)  4s:2 6s:1`  (striker marked with *)
     - `Kumar   12 (10)  4s:1 6s:0`
   - **Bowling**
     - `Suresh  3.3 ov  0 M  28 R  1 W  Eco 8.00`
   - Compact on mobile (2-line rows).

4. **This over / recent balls**
   - Label: `This over / ఈ ఓవర్` + over number
   - Ball chips in order: `[1] [4] [W] [Wd] [0] [2] [ ]`
   - Color: normal=grey, 4/6=green, wicket=red, wide/noball=amber, dot=light.
   - `Last ball: 2 runs / చివరి బంతి: 2 పరుగులు`

5. **Mini scorecard (expandable)**
   - Tabs/accordion: `Batting / బ్యాటింగ్` | `Bowling / బౌలింగ్`
   - Batting list: all batters who batted + current (runs, balls, 4s, 6s, out/how)
   - Bowling list: bowlers used (O, M, R, W, Eco)
   - Extras: `Wides 5, No balls 1, Byes 2, Leg byes 0, Total 8`
   - Fall of wickets (simple): `24-1 (Ravi, 3.2 ov), 60-2 (...)`

6. **Match info**
   - Toss: `Team A won toss and chose to bat / టాస్ గెలిచి బ్యాటింగ్ ఎంచుకుంది`
   - Match #, overs limit, date/time
   - Scorer name (optional)

7. **Live status footer**
   - `Updated 3s ago / 3 సెకన్ల క్రితం అప్డేట్`
   - Connection dot: green=live, amber=reconnecting, red=offline
   - If stale: `Reconnecting... showing last score`

8. **Share block**
   - `Share on WhatsApp / వాట్సాప్‌లో షేర్ చేయండి` big button
   - Copy link button

### WhatsApp share text (auto-built)
- Live: `🏏 Pongal Cup LIVE: Team A 86/2 (9.3 ov) vs Team B. Ravi* 24(18). Need 35 from 27. Watch: <link>`
- Result: `🏏 Pongal Cup RESULT: Team A 121/6 (10 ov) beat Team B 118/9 (10 ov) by 3 runs. <link>`
- Text uses English for maximum readability in WhatsApp; match page itself is bilingual.

### States
- Upcoming: teams, scheduled time, "Score will appear when match starts / మ్యాచ్ ప్రారంభమైనప్పుడు స్కోరు కనిపిస్తుంది".
- Innings break: 1st innings card + "2nd innings starting soon".
- Completed: result headline, final card, no live dot.
- Disconnected: banner + last updated age.

---

## 3) Scorer PIN Entry (`/score` and `/score/:id`)
**Goal:** fast access for scorer on phone.

### Layout
- Header: `Scorer / స్కోరర్` + language toggle
- Match card (preselected when opened from `/score/:id`)
- PIN input (4-6 digit numeric keypad, masked)
- `Continue / కొనసాగించు` button
- Error: `Wrong PIN / తప్పు PIN`
- Note: "For match scorers only. Ask admin for PIN."

---

## 4) Match Setup (`/score/:id/setup`)
**Goal:** capture players before first ball (required for player-name scoring).

### Layout
1. **Toss & innings**
   - Toss won by: Team A / Team B
   - Chose to: Bat / Bowl
   - Overs: prefilled from fixture (editable by admin only)

2. **Select opening players**
   - Batting team: (auto from toss)
   - `Striker / స్ట్రైకర్`: dropdown + type-new-name
   - `Non-striker / నాన్ స్ట్రైకర్`: dropdown + type-new-name
   - `Opening bowler / మొదటి బౌలర్`: dropdown + type-new-name
   - Player suggestions come from team roster (admin-entered); scorer can type a new name.

3. **Start**
   - `Start 1st Innings / 1వ ఇన్నింగ్స్ ప్రారంభించు` button
   - Validation: striker != non-striker, bowler selected.

### Second-innings setup
- Shows target.
- Select opening striker/non-striker (chasing team) + opening bowler (defending team).
- `Start 2nd Innings / 2వ ఇన్నింగ్స్ ప్రారంభించు`

---

## 5) Scorer Console (`/score/:id`) (most critical)
**Goal:** record every ball in 1 tap; always know what's happening.

### Layout (top to bottom, fits one phone screen for main actions)
1. **Top status bar**
   - `Match 3: Team A vs Team B`
   - Sync: green `Synced` / amber `Syncing...` / red `Offline (3 queued)`
   - `Undo / వెనక్కి` button (always visible, top-right)

2. **Live score panel**
   - `Team A  86/2  (9.3 / 10 ov)`
   - CRR / Target+RRR line
   - This over: `[1] [4] [.] [W] [1] [_]`

3. **Current players panel**
   - Striker: `Ravi *  24 (18)`  [Swap]
   - Non-striker: `Kumar  12 (10)`
   - Bowler: `Suresh  3.3-0-28-1`
   - `Swap striker / స్ట్రైకర్ మార్చు` small button

4. **Run buttons (large grid, primary action)**
   - Row: `0` `1` `2`
   - Row: `3` `4` `6`
   - Tap = record legal ball with that many runs. Updates striker runs/balls, team total, over ball.

5. **Extras & wicket row**
   - `WD` `NB` `BYE` `LB` `WICKET`
   - `WD / వైడ్`: adds 1 wide run (MVP default). Optional picker `+0..+5` extra runs (small popover).
   - `NB / నో బాల్`: adds 1 no-ball run; bat runs can be added via run picker (MVP: NB+0 default, picker for bat runs).
   - `BYE / LEG BYE`: opens run picker (1-4), records as bye/lb ball.
   - `WICKET / వికెట్`: opens wicket sheet.

6. **Wicket sheet (bottom sheet/modal)**
   - Dismissal type: Bowled / Caught / Run out / LBW / Stumped / Hit wicket / Other
   - Runs completed on ball? (0-3, for run out)
   - New batsman: select from roster or type name
   - `Confirm Wicket` / `Cancel`
   - Also marks bowler wicket when applicable.

7. **End-of-over flow (auto + manual)**
   - After 6 legal balls: prompt `Over complete. Select next bowler / ఓవర్ పూర్తి. తదుపరి బౌలర్ ఎంచుకోండి`
   - Bowler picker (cannot be same as previous over's bowler - validation)
   - Striker auto-swaps at over end (standard rule); manual swap available.

8. **Match controls (collapsed "More" section)**
   - `Change bowler`
   - `Change batsman` (retire/injury)
   - `Edit last ball` (advanced; prefer undo)
   - `End innings / ఇన్నింగ్స్ ముగించు` (confirm)
   - `End match / మ్యాచ్ ముగించు` (confirm + result preview)
   - `Manual score correction` (admin-level, logged)

### Scoring behavior (ball-by-ball rules)
- Legal ball (`0-6`, BYE, LB, WICKET on legal delivery): increments ball count.
- Wide/No-ball: adds extra, does NOT increment legal ball count (standard cricket; configurable if village uses simplified rules).
- Undo: removes last ball event and recomputes state (score, balls, striker, bowler stats). Undo stack shows last action label.
- Double-tap guard: ignore same action within 300ms; each event has client-generated id for idempotency.
- All events append to `ball_events`; `match_state` is recomputed/updated atomically.

### States
- Not started: redirect to setup.
- Innings break: show 1st innings summary + `Start 2nd innings` (goes to setup step for 2nd innings).
- Match complete: final score + `Share result` + read-only.
- Offline: allow scoring, queue events locally, show `Offline - 3 balls queued`, auto-flush on reconnect.

---

## 6) Admin PIN Entry (`/admin`)
- `Admin / అడ్మిన్` title + language toggle
- 4-6 digit PIN
- `Continue / కొనసాగించు`
- Wrong PIN error.

---

## 7) Admin Dashboard (`/admin/dashboard`)
**Goal:** organizer sets up everything before tournament and handles issues on match day.

### Tabs/sections
1. **Overview**
   - Tournament name (EN + TE), village, dates
   - Stats: matches total / live / completed
   - Quick actions: `Create match`, `Go to live match`, `Share tournament link`

2. **Teams & Players**
   - Add team: name, short code (e.g., KPM), optional color
   - Team player roster: add player names (one per line or quick-add)
   - Used by scorer setup for name suggestions
   - Edit/delete team (confirm; warn if used in matches)

3. **Fixtures / Matches (one ground schedule)**
   - Create match form:
     - Match number (auto)
     - Team A / Team B (dropdown)
     - Overs (default 10; editable)
     - Date/time
     - Scorer PIN (per match or default)
     - Status: Upcoming
   - Match list (ordered by time):
     - `#1  9:00 AM  Team A vs Team B  [Upcoming]`
     - Actions: `Edit`, `Open scorer`, `Open live page`, `Set LIVE`, `Mark completed`, `Delete`
   - `Set LIVE` enforces one-ground rule (only one live match).

4. **Points Table (automatic)**
   - Read-only computed table: `# Team P W L T NR NRR Pts`
   - Recalculate button (safety)
   - Manual override toggle (admin only, for exceptional cases) with audit note
   - Rules config: points for win/tie/no-result (defaults: Win=2, Tie/NR=1, Loss=0)

5. **Scoring Rules / Settings**
   - Overs per match (default)
   - Wide/no-ball runs (default 1)
   - Wide/no-ball re-bowled (default yes)
   - Points rules
   - Admin PIN / default scorer PIN

6. **Manual correction (emergency)**
   - Select match
   - Edit match_state: batting team, runs, wickets, overs, balls, striker, non-striker, bowler, target, status
   - "Apply correction" with required note (audit log)
   - "Rebuild state from ball events" action

7. **Share / QR**
   - Tournament link + QR code
   - Per-match link + QR
   - WhatsApp message templates (EN/TE)
   - Print-friendly QR poster view (tournament name + QR + "Scan for live score")

### States
- First-time setup wizard: `1. Tournament details -> 2. Add teams -> 3. Add fixtures -> 4. Share link`

---

## Components (reusable)
- `LangToggle` (EN/తెలుగు)
- `MatchCard` (live/upcoming/completed)
- `LiveBadge`, `StatusPill`
- `ScoreBoard` (team rows + context line)
- `BallChip` (run/wicket/extra color coding)
- `PlayerLine` (batsman/bowler stat row)
- `ShareWhatsAppButton` (builds message from match state + locale)
- `ConnectionStatus` (dot + last updated)
- `PINInput`
- `ConfirmDialog`
- `ScoreButton` (large scorer tap target)
- `PlayerPicker` (roster dropdown + type new name)
- `PointsTable`
- `Toast` (saved/queued/undone)

## Data model (updated for these decisions)

### `tournaments`
- id, name_en, name_te, village, start_date, end_date, overs_per_match, points_win, points_tie, points_loss, admin_pin_hash

### `teams`
- id, tournament_id, name, short_name, color

### `players`
- id, team_id, name, active

### `matches`
- id, tournament_id, match_number, team_a_id, team_b_id, overs_limit, scheduled_at, status (`upcoming|live|innings_break|completed`), toss_winner_team_id, toss_decision (`bat|bowl`), batting_team_id, scorer_pin_hash, venue_label (default "Ground 1")

### `match_state` (one doc per match, realtime-subscribed)
- match_id, status, innings (1|2)
- batting_team_id, bowling_team_id
- score, wickets, overs_completed, balls_in_over (legal balls)
- striker: { player_id, name, runs, balls, fours, sixes }
- non_striker: { player_id, name, runs, balls, fours, sixes }
- bowler: { player_id, name, overs, balls, maidens, runs, wickets }
- current_over_balls: ["1","4","W","Wd","0","2"]
- extras: { wides, noballs, byes, legbyes, total }
- target, first_innings_score
- result_text_en, result_text_te
- last_ball_label, last_updated_at, updated_by

### `ball_events` (append-only, for undo/audit/rebuild)
- id (client-generated for idempotency), match_id, innings, over, ball_in_over, seq
- type (`run|wide|noball|bye|legbye|wicket`)
- runs_bat, runs_extra, total_runs
- wicket: { is_wicket, kind, out_player_id, new_player_id }
- striker_id, non_striker_id, bowler_id
- timestamp, scorer_client_id

### `points_table` (derived, can be cached)
- tournament_id, team_id, played, won, lost, tied, no_result, runs_for, overs_faced, runs_against, overs_bowled, nrr, points

## Automatic NRR / points rules
- On match completion (or correction), recompute points for both teams.
- **Points:** win=2, tie/no-result=1, loss=0 (admin configurable).
- **NRR:** `(runs scored / overs faced) - (runs conceded / overs bowled)`.
- All-out innings counts as full allotted overs for NRR (standard rule).
- One-ground schedule means no simultaneous match conflicts; points update instantly after match end.

## Visual direction
- **Palette:** marigold `#F4A300`, leaf green `#1F7A4A`, wicket red `#D83A3A`, cream `#FFF9F0`, ink `#1E1E1E`, muted `#6B7280`.
- **Typography:** Noto Sans / Noto Sans Telugu (supports both English and Telugu cleanly). Big tabular numerals for scores.
- **Style:** festive but utilitarian; high contrast; large score numbers; no tiny grey text.
- **Motion:** subtle score-change flash on live page; no heavy animations.

## Delivery plan (updated)
1. **Day 1-2:** finalize rules (overs, wide/NB rules, points, team names/rosters).
2. **Day 3-5:** project + Firebase setup, data model, admin teams/fixtures/rosters.
3. **Day 6-9:** scorer console (ball-by-ball + player tracking) + public live match page + realtime sync.
4. **Day 10-11:** home page, automatic points table, bilingual EN/TE toggle, WhatsApp share, PIN gates.
5. **Day 12-13:** offline/reconnect hardening, double-tap/idempotency, full-match simulation on phones.
6. **Tournament prep:** enter fixtures/rosters, print QR poster, train 2 scorers + 1 backup.

## Open implementation notes (for build phase)
- Use client-generated ball event IDs so retries don't double-count.
- Keep `match_state` as the single fast-read document; compute it from events on write (or Cloud Function/transaction).
- For free tier safety: one active listener per viewer per open match; avoid per-ball list listeners on home page (home listens to match summaries only).
- Bilingual strings stored in a simple `en.json`/`te.json` dictionary; no heavy i18n framework needed.
