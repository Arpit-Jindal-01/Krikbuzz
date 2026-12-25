# Krikbuzz Live

A mobile-first, real-time cricket match centre. Every ball reaches every fan within a second, a reconnecting phone catches up on exactly what it missed, fans predict each over, chat, and ask an AI that is only allowed to quote the ball data.

**Live:** https://krikbuzz-production.up.railway.app

An always-live demo match (simulated play, real player names) bowls a ball every 2.5 s and loops forever, so there is always something to watch.

| Where to read | What is there |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Reconnect replay, how the AI is kept from inventing stats, and what breaks first at 100,000 fans |
| [API.md](API.md) | Every REST endpoint and WebSocket message |
| [SPEC.md](SPEC.md) | The contract and every design decision made along the way |

## Features

- **Live centre:** score, last six balls, batters, bowler, scorecard, ball-by-ball commentary in English / हिंदी / Hinglish, celebrations for fours, sixes and wickets, and a "While you were away" recap after a reconnect.
- **Prediction Arena:** call the runs range of the next over (0-5, 6-10, 11+). Exact range +10, neighbouring range +3. Crowd split is revealed when the over locks. Live leaderboard with rank movement.
- **Fan Zone:** realtime chat (5 messages / 10 s, moderated in English and Hinglish) and reaction bursts.
- **Ask the match:** grounded Q&A. Every answer lists the balls it is based on; out-of-scope questions are refused.
- **Installable and offline:** add to home screen; the last match scorecard opens with no network. Optional push alert on every wicket.
- **Voice Ask:** mic button in Ask (English or Hindi), plus an innings summary card with three highlights.
- **Profile, notifications, settings:** stats, achievements, history, live notification feed, Lite mode, admin simulator panel.

## Feature status

| Brief item | Status | Where / how it is checked |
|---|---|---|
| M1 Auth and roles | Done | `routes/auth.ts`, `auth/guard.ts`. Signup always creates a `fan`; `auth.test.ts` covers self-promotion, 401 and 403 |
| M2 Live feed | Done | `services/balls.ts` (gapless `seq`), `shared/` scoreboard. Overs count legal balls only |
| M3 Realtime and replay | Done | `realtime/hub.ts`. `scripts/load.mjs` checks 50 clients and reconnects on the live link |
| M4 Predictions | Done | `services/predictions.ts`. One per fan per over (unique constraint, 409), 423 once the over starts, 10 / 3 / 0 points |
| M5 Fan chat | Done | `services/chat.ts`, `moderation.ts`. 5 messages per 10 s (429), abuse blocked with 422 by local rules plus the LLM |
| M6a Commentary | Done | `ai/lineBank.ts`. The LLM writes sets of lines per kind of ball ahead of time; each ball fills one in with its own facts, instantly. Rare mixed balls (for example runs off a no-ball) use our own template |
| M6b Ask the match | Done | `services/ask.ts`, `askTools.ts`. Numbers are computed in code; the LLM only routes and rewords. Works without the LLM |
| M7 Product quality | Done | Mobile-first UI, loading / empty / error states, keyboard focus, screen-reader announcer |
| G1 Two instances with Redis | Done, not used in production | `docker compose up`, `redisBus.test.ts` (runs in CI). The live link is one instance |
| G2 Innings summary | Done | `services/summary.ts`: headline and 3 highlights, each citing its balls. Template wording when the LLM is unavailable |
| Bonus: wicket push | Done in the PWA | Not available in the Android WebView app |
| Bonus: offline scorecard | Done | Service worker plus a saved snapshot |
| Bonus: voice Ask | Done where the browser supports speech recognition | `web/src/lib/speech.ts` |

**Is the LLM answering right now?** `GET /api/ai/status` shows calls, failures and the last error kind (for example `http 429` when a daily limit is reached), the requests left today and the size of the line bank. Nothing breaks when it is down: wording falls back to templates.

**Known limits:** the demo match is simulated, player profile stats come only from matches played in this app, and the win estimate on the Live tab is a simple heuristic, not a trained model.

## Test logins

| Role | Email | Password |
|---|---|---|
| Fan | `demo@krikbuzz.live` | `demo-fan-2026` |

The fan login is public on purpose (it is also offered on the sign-in screen), or sign up with any email. The admin login is not published because this repo is public and an admin can pause or reset the live match. To try admin locally, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`; the account is created on boot.

## Run locally

Requirements: Node 20+ and Postgres 14+.

```bash
npm install
cp .env.example .env       # then edit DATABASE_URL, JWT_SECRET, ADMIN_*
npm run build
npm start                  # http://localhost:3000
```

Development with hot reload: `npm run dev` (API on :3000, Vite on :5173).
Without `DATABASE_URL` only `/api/health` works (the process stays up and says so).

### Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (required for anything but health) |
| `JWT_SECRET` | Signs bearer tokens. Set it in production, otherwise tokens reset on every restart |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seeds the one admin account. Signup can never create an admin |
| `AI_PROVIDER` | `groq`, `gemini` or `none` (default). The app is fully functional with `none` |
| `GROQ_API_KEY`, `GEMINI_API_KEY` | Free-tier keys. If both are set, the non-primary one is the fallback |
| `GROQ_MODEL`, `GEMINI_MODEL` | Optional model overrides. Groq default is `openai/gpt-oss-20b` (`llama-3.1-8b-instant` was retired on 2026-08-16) |
| `GROQ_BACKUP_MODEL` | Used when the main Groq model is out of requests (Groq counts each model separately). Default `openai/gpt-oss-120b` |
| `REDIS_URL` | Optional. Enables multi-instance mode: Redis pub/sub bus and a leader lock for the simulator |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional. Enables wicket push notifications. Generate with `npx web-push generate-vapid-keys` |
| `CRICKET_API_KEY` | Optional. Free key from cricketdata.org. Adds a "Real matches" row on Home with live scores of real games (score only, scores every 30 minutes, fixtures every 2 hours to stay inside the free 100 calls a day, shared through Postgres). Predictions, chat and Ask stay on the demo match |
| `SIM_BALL_MS` | Demo ball interval in ms, default 2500. The brief requires at most 3000 |
| `PORT` | Defaults to 3000 (Railway sets it) |

**Admin:** sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Settings then shows the simulator panel (start, pause, reset, skip 10 balls, force a wicket), which calls `POST /api/matches/:id/simulate`. Never commit real credentials; `.env` is git-ignored.

## Android app

The web app is an installable PWA (manifest, icons, service worker). `android/` wraps it in a small self-contained WebView app (about 60 KB, no Chrome dependency, Android 5+), with microphone permission for voice Ask and an offline retry screen. The built debug APK is served at `/krikbuzz-live.apk`.

```bash
cd android
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ANDROID_HOME=~/Library/Android/sdk ./gradlew assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk ../web/public/krikbuzz-live.apk
```

Install: open `https://<your-app>/krikbuzz-live.apk` on the phone, allow "install unknown apps" for the browser, then open Krikbuzz Live. To use the PWA instead, open the site in Chrome and choose Add to Home screen. Web push alerts work in the PWA; the WebView app does not show them.

## Tests

```bash
npm test                   # shared, server and web suites
```

Server tests need Postgres. They create an isolated schema per test file in `TEST_DATABASE_URL` (default `postgres://postgres@localhost:54329/krikbuzz_test`) and drop it afterwards. CI (`.github/workflows/ci.yml`) runs build + tests against a Postgres service on every push.

AI paths are tested with a scripted fake provider, so no key or network is needed.

### Against a deployment

```bash
node scripts/smoke.mjs https://krikbuzz-production.up.railway.app          # contract checks (creates one throwaway fan)
node scripts/load.mjs  https://krikbuzz-production.up.railway.app 50 40    # 50 fans, 40 s: fan-out latency + reconnect replay
node scripts/predict-bots.mjs <url> 6 120                                  # bots that predict every over
```

## Two instances with Redis

```bash
docker compose up --build      # app1 on :3001, app2 on :3002, Postgres, Redis
```
Both serve the same live match. The instance holding the Redis lock runs the simulator; stop it and the other takes over within ~10 s. Tests: `TEST_REDIS_URL=redis://localhost:6379 npm test` (skipped without it).

## Deploy (Railway)

1. Create a Railway project with a Postgres plugin and a service from this GitHub repo (branch `main`).
2. Set `DATABASE_URL` (reference the Postgres plugin), `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. Optionally `AI_PROVIDER` and a key.
3. Build is `npm run build`, start is `npm start`. Migrations and seeding run on boot.
4. Every push to `main` redeploys. Check `/api/health`, then run the smoke script.

## AI usage log

I used Claude Code (Claude Sonnet 5.5, then Claude Opus 5.6) throughout the build. Commits it helped write carry a `Co-Authored-By: Claude` line, so the git history shows exactly where.

| Area | What AI did | How it was checked |
|---|---|---|
| Planning | Turned the brief into `SPEC.md` and the `CHECKLIST.md` build order | Compared with the brief's contract |
| Server | Wrote most of the API, hub, simulator and prediction code | Unit and contract tests, `scripts/smoke.mjs` and `scripts/load.mjs` on the live link |
| Web and Android | Wrote most of the UI from my design direction and feedback | Browser checks at phone width, and my own use of the app |
| Tests and docs | Wrote the test suites and drafted these documents | CI on every push |

**Mistakes that were caught and fixed**

- The default Groq model had been retired, so every AI call failed silently behind the fallback. Fixed the model and logged failures.
- Player photo lookups cached API errors as "no photo". Errors are no longer cached, and there is a test for it.
- One LLM call per ball used up the free daily limit, after which every line silently fell back to templates. Replaced with the line bank, daily budgets and a public status endpoint.
- The ball gap was changed to 5 s, which breaks the brief's 3 s rule. Found by re-reading the brief, and set back to 2.5 s.
- A timing test read the ball count while a ball was still being written, so CI failed now and then. The test now waits for it.

**Where AI is not trusted.** Inside the product, the LLM never calculates a score or statistic, never awards points and can never allow a message that the local rules blocked. See [ARCHITECTURE.md](ARCHITECTURE.md), section 2.

## Repo layout

```
shared/   pure cricket logic used by server and web (scoreboard, scorecard, prediction scoring)
server/   Fastify API, WebSocket hub, match simulator, AI layer, Postgres access
web/      React + Vite + Tailwind PWA
scripts/  smoke, load and bot scripts
```
