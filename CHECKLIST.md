# CHECKLIST.md: Krikbuzz Live (one night, solo)

## How to use (saves tokens)
1. Task 0.1 copies SPEC.md into the repo. After that every prompt is short: it points at `§N` of SPEC.md.
2. Paste one prompt at a time. Tick the box when "Done when" is true, then commit.
3. Run `/clear` between blocks. Start each block with: `Read SPEC.md and CHECKLIST.md. Do task X.Y.`
4. Add to any prompt if you want terse replies: `Reply in <=5 lines.`
5. Cut line: if behind at hour 8, skip anything marked (cut-first).

---
## BLOCK 0: Setup (0:45)
- [x] **0.1 Repo + spec.** Prompt: `git init in <FOLDER>. npm workspaces shared/server/web per SPEC §1. Copy SPEC.md and CHECKLIST.md in. Add .gitignore, .env.example (DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, AI_PROVIDER, GROQ_API_KEY, GEMINI_API_KEY). First commit.` Done when: tree exists, commit made.
- [x] **0.2 Skeleton.** Prompt: `Fastify server: GET /api/health, WS /ws echoing hello, static-serve web/dist. Vite React TS skeleton in web. Root scripts: dev, build, start. Tests runner vitest.` Done when: `npm run build && npm start` serves page and health locally.
- [x] **0.3 Deploy (you do the Railway clicks).** Prompt: `Give me the exact Railway steps for this repo (build/start cmds, Postgres plugin, env vars). Then I'll verify health and wss.` Done when: live URL returns {"status":"ok"} and WS connects.

## BLOCK 1: Backend core (1:15 + extras)
- [x] **1.1 DB.** Prompt: `Postgres via pg + plain SQL migrations run on boot, schema per SPEC §4. Local postgres via docker-compose. Test helper that creates a fresh schema.` Done when: migrations run clean locally and on Railway.
- [x] **1.2 Auth.** Prompt: `Auth per SPEC §2: argon2, JWT, signup forces fan, admin seed from env, requireAuth/requireAdmin hooks, GET/PATCH /api/me. Tests: 401/403, duplicate email, bad input.` Done when: tests pass.
- [x] **1.3 Scoreboard fn.** Prompt: `In shared/: pure scoreboard(balls, config) per SPEC §5 (runs, wkts, overs legal-only, rr, target, rrr, ballsLeft). Table-driven vitest incl. wides, no-balls, byes, wicket, innings end.` Done when: tests pass.
- [x] **1.4 Scorecard fn.** Prompt: `In shared/: batting card (R,B,4s,6s,SR,how out), bowling (O,M,R,W,Econ), partnership, fall of wickets, extras, from balls. Vitest.` Done when: tests pass.
- [x] **1.5 Seed data.** Prompt: `Seed fictional teams/players SPEC §7, matches list (demo live, 2 completed generated headlessly by the engine once it exists, 2 upcoming). Stub completed seeding until task 2.2.` Done when: GET /api/matches returns list.

## BLOCK 2: Realtime (1:30)
- [x] **2.1 Ball service.** Prompt: `appendBall(matchId, ball): one txn increments matches.last_seq, inserts ball with scoreboard snapshot, then publishes on a Bus interface (in-memory impl). GET /api/matches/:id/balls?since. Tests incl. concurrent appends keep seq gapless.` Done when: tests pass.
- [x] **2.2 Simulator engine.** Prompt: `Engine per SPEC §5: state machine ball -> over break (phase events) -> innings break -> chase -> new cycle, seeded probability model with realistic wicket/boundary/extras rates, 2.5s pace, pause/skip/force-wicket hooks. Headless fast mode for seeding. Starts on boot for match 'demo'. Unit-test determinism with a seed.` Done when: demo loops across innings with monotonic seq. Then finish 1.5 completed-match seeding.
- [x] **2.3 WS hub.** Prompt: `WS hub on /ws?matchId&since per SPEC §3: subscribe live first and buffer, replay since from DB (ring buffer later), flush buffer skipping seq<=last sent, hello msg, presence count, heartbeat ping, anon ok. Serialize each ball once and send same string to all sockets.` Done when: manual client gets ordered replay then live.
- [x] **2.4 Simulate endpoint.** Prompt: `POST /api/matches/:id/simulate per SPEC §2, admin only. Tests for 401/403/200.` Done when: tests pass.
- [x] **2.5 Realtime tests.** Prompt: `Integration test: client connects, drops, reconnects with since=N while engine keeps emitting; assert no gaps, no dups, strictly ordered. Contract tests for health, auth, matches, balls.` Done when: pass.
- [ ] **2.6 Latency script + deploy.** Prompt: `scripts/load.ts: N WS clients (default 50), server stamps ts, report p50/p95/max delivery latency and missing balls. Deploy and run against the live URL.` Done when: p95 < 1s on live link.

## BLOCK 3: Frontend foundation (1:30)
- [ ] **3.1 Design system base.** Prompt: `Tailwind tokens SPEC §8, self-hosted fonts, phone-frame layout (centered 430px column on desktop, full on mobile), safe-area padding, reduced-motion CSS, global focus-visible ring.` Done when: sample screen renders correctly at 390px and desktop.
- [ ] **3.2 UI kit.** Prompt: `Components: Button(97% press), Card, Chip, BallChip(0,1,2,3,4,6,W,Wd,Nb colors), Avatar(gradient initials), Input, Toggle, Sheet, Toast, Skeleton shimmer, CountdownRing, TeamCrest(svg initials+color), RollingNumber (CSS digit roll 350ms), ConnectionBanner. Accessible labels.` Done when: a /kit dev route shows all.
- [ ] **3.3 Shell + clients.** Prompt: `App shell: fixed 5-tab bar (Home/Live/Predict/Fans/Ask AI) with sliding lime indicator, 200ms transitions, keep tab state. API client with bearer token, zustand stores. WS client: reconnect with backoff, send since=lastSeq, dedupe by seq, emits events, tracks online/reconnecting/synced for banner and recap.` Done when: tabs work, WS reconnect survives server restart.
- [ ] **3.4 Splash + onboarding.** Prompt: `Screens 01-02: SVG/CSS stadium lights, logo reveal, tagline; 3 swipeable slides per brief, progress dots, Continue. Skip once seen (localStorage).` Done when: flows into auth.
- [ ] **3.5 Sign in / Sign up.** Prompt: `Screens 03-04 per mockup (no social login/forgot password). Show/hide password, inline validation, loading state, API errors, terms checkbox on signup, route guard.` Done when: can sign up and land on Home.

## BLOCK 4: Live experience (1:30)
- [ ] **4.1 Match store.** Prompt: `Match store keyed by seq: hydrate via REST balls?since=0 then WS; derive score/recent balls/batters/bowler; mark each ball live vs replayed (replayed if received during catch-up or ts older than 5s). Update store BEFORE any animation.` Done when: store matches server scoreboard.
- [ ] **4.2 Live Centre.** Prompt: `Screen 06 per mockup: crest header, big mono score, overs, CRR/target/RRR, last-6 ball chips, batters/bowler cards, grounded insight card (SPEC §10) with one-line AI commentary, sub-tabs Info/Live/Scorecard/Commentary, skeleton + error states, pulsing LIVE pill.` Done when: matches mockup at 390px, no overflow.
- [ ] **4.3 Celebrations.** Prompt: `Six/four/wicket effects per SPEC §9 as an overlay component driven by a throttled queue (one at a time, max 2 queued, live balls only), navigator.vibrate, off when reduced-motion/Lite. Score roll + lime flash on change.` Done when: admin force-wicket shows effect; replay after reconnect shows none.
- [ ] **4.4 Commentary screen.** Prompt: `Screen 07: timeline sorted by seq, over separators with over summary, ball chips, wicket/boundary tags, commentary line under ball (update in place on `commentary` msg), newest highlight 300ms, filters All/Wickets/Boundaries, EN/हिं/Hinglish toggle, jump-to-latest pill when scrolled up.` Done when: no dup/reorder while streaming.
- [ ] **4.5 Scorecard screen.** Prompt: `Screen 08: innings tabs, batting and bowling tables with no horizontal overflow at 360px, extras, partnership, fall of wickets, using shared scorecard fn.` Done when: numbers equal server derivation.
- [ ] **4.6 Recap card (USP).** Prompt: `After reconnect, show dismissible card 'You missed N balls: W wickets, R runs' computed from the replayed balls only.` Done when: appears after toggling network off/on.

## BLOCK 5: Predictions (1:00)
- [ ] **5.1 Predictions backend.** Prompt: `Per SPEC §2/§5: phase tracking (open/locked) emitted as WS `phase`, POST predictions validation (only upcoming over, 409 dup via UNIQUE, 423 locked), idempotent scoring txn after over completes (10/3/0), leaderboard (totals, accuracy, rank), WS leaderboard + prediction_scored, GET crowd split, predictions/me. Tests: lock boundary, double submit, scoring, idempotency.` Done when: tests pass.
- [ ] **5.2 Prediction Arena.** Prompt: `Screen 09: 'Call the Over', 3 big cards with '+10 exact · +3 adjacent', real countdown from phase.closesAt, select scale+lime glow, submit spinner->check, locked state with explanation, result + points count-up, crowd split bars after lock, my history.` Done when: full cycle works across two overs.
- [ ] **5.3 Leaderboard.** Prompt: `Screen 10: podium top 3, ranked list, avatars, points count-up, accuracy, rank arrows, current user pinned/highlighted, FLIP position transitions, empty state.` Done when: updates live after an over scores.

## BLOCK 6: Chat + AI (1:15 + extras)
- [ ] **6.1 AI layer.** Prompt: `server/ai: Provider interface (groq, gemini, none) via env, JSON-mode helper, timeout, simple token-bucket per provider, priority queue (moderation/ask > commentary), fallback chain, 'none' mode returns null. Unit-test with fake provider.` Done when: works with AI_PROVIDER=none.
- [ ] **6.2 Commentary.** Prompt: `SPEC §6: template commentary for every ball in en/hi/hinglish written at append time; async LLM upgrade only if viewers>0 and budget ok, one call returns all 3 langs as JSON, validator (numbers/names subset of ball data) else keep template, UPDATE ball + WS `commentary`. Tests for validator and fallback.` Done when: ball feed never waits; invented number gets rejected in test.
- [ ] **6.3 Chat backend.** Prompt: `POST/GET chat per SPEC §2/§6: auth, sliding-window 5/10s per user (429), moderation local blocklist (English+Hinglish) then LLM with 1.5s timeout (422 on block), persist, WS broadcast; reactions aggregator broadcast 1/s (cut-first); presence count. Tests: rate limit, moderation 422, AI-down fallback.` Done when: tests pass.
- [ ] **6.4 Fan Zone UI.** Prompt: `Screen 11: bubbles, avatars, timestamps, online count, composer above tab bar, send press feedback, slide-in messages, new-message pill, 429/422 toasts with friendly text, empty+loading states, reaction bar (cut-first).` Done when: two browsers chat in realtime.
- [ ] **6.5 Ask backend.** Prompt: `POST ask per SPEC §6: LLM routes question to a fixed tool with args, deterministic executor over DB, LLM phrases, number post-check, receipts=ball seqs, refusal for out-of-scope, answer cache keyed (normalized question, lastSeq), deterministic template fallback if AI down. Tests with fake provider: top scorer, wickets, unanswerable, hallucinated number rejected.` Done when: tests pass.
- [ ] **6.6 Ask UI.** Prompt: `Screen 12: AI identity header, suggested chips (no projections), chat cards, 3-dot thinking that stops on response, tappable receipts chip listing balls, refusal card, AI-unavailable state, input with mic placeholder only if voice is built.` Done when: answers match the scorecard.

## BLOCK 7: Remaining screens (1:00)
- [ ] **7.1 Stats API.** Prompt: `GET /api/me/stats: points, rank, accuracy, matches, history, achievements by simple rules (first prediction, 3-streak, top 5).` Done when: tested.
- [ ] **7.2 Home.** Prompt: `Screen 05: greeting, avatar, bell with unread dot, featured live card (main focus), upcoming/completed list, shortcuts to Predict/Leaderboard/Fan Zone, my stats, skeleton.` Done when: matches mockup.
- [ ] **7.3 Profile.** Prompt: `Screen 13 from /me/stats, edit name, achievements, history.` Done when: real data shown.
- [ ] **7.4 Notifications.** Prompt: `Screen 14: local feed (persisted) built from real WS events: wicket, four/six, prediction scored, rank change, match phase; filter chips; mark all read; toast for new.` Done when: events appear live.
- [ ] **7.5 Settings.** Prompt: `Screen 15: working toggles (notifications, sound/vibration, Lite mode), account name, Privacy and Help as simple sheets, logout, admin-only panel (start/pause/reset/skip ball/force wicket) calling /simulate.` Done when: no dead buttons.

## BLOCK 8: Polish + ship (1:00)
- [ ] **8.1 States audit.** Prompt: `Audit every screen for loading, empty, error, offline ('Connection interrupted...'), reconnected, AI-unavailable, prediction-locked states per brief. Fix gaps.` Done when: checklist per screen is ticked.
- [ ] **8.2 A11y.** Prompt: `aria-live region announcing new balls (polite), labels on icon buttons, focus order, keyboard use of tabs/cards, contrast check.` Done when: keyboard-only pass works.
- [ ] **8.3 Mobile review.** Prompt: `Open the app in the browser at 360/390/430 widths, screenshot all 15 screens, fix overflow/spacing/alignment.` Done when: no horizontal scroll anywhere.
- [ ] **8.4 Tests + CI.** Prompt: `Make sure unit tests cover scoreboard, scorecard, scoring, rate limit, validators, replay merge; contract tests cover every endpoint. Add GitHub Actions running build+test.` Done when: all green.
- [ ] **8.5 Docs.** Prompt: `README (run, env, admin creds, deploy), ARCHITECTURE.md answering: reconnect replay, AI grounding, what breaks first at 100k fans (reconnect storm/replay queries -> chat writes -> sockets per node -> LLM limits). API.md from SPEC §2/§3.` Done when: written.
- [ ] **8.6 Final deploy + smoke.** Prompt: `Deploy, run contract smoke + load script against the live URL, fix anything.` Done when: p95<1s, all contract calls pass live.

---
## BONUS (only if time; in this order)
- [ ] **B1 PWA offline scorecard.** `Manifest, icons, service worker caching shell + last match state/scorecard in IndexedDB; offline banner.`
- [ ] **B2 Voice Ask.** `Web Speech API (en-IN/hi-IN) mic button in Ask; graceful no-support state.`
- [ ] **B3 G2 Innings summary.** `At innings end compute 3 highlights deterministically, LLM phrases with validator, store in summaries, GET /summary, card in Live.`
- [ ] **B4 G1 Redis.** `Redis Bus impl, leader lock for simulator, docker-compose with 2 instances, test that a client on instance B gets balls from A.`
- [ ] **B5 Wicket push.** `Web Push VAPID, subscribe in Settings, send on wicket.`

## Hour checkpoints
h1 deployed skeleton · h3 replay works live · h5 Live Centre animated · h7 predictions+chat · h9 Ask+remaining screens · h10 polish · h11 final deploy. If behind at h7: drop reactions, Lite, Hinglish toggle, achievements.
