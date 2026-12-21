# Krikbuzz Live

A mobile-first, real-time cricket match centre. Every ball reaches every fan within a second, a reconnecting phone catches up on exactly what it missed, fans predict each over, chat, and ask an AI that is only allowed to quote the ball data.

**Live:** https://krikbuzz-production.up.railway.app

An always-live demo match (fictional teams and players) bowls a ball every 2.5 s and loops forever, so there is always something to watch.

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
| `REDIS_URL` | Optional. Enables multi-instance mode: Redis pub/sub bus and a leader lock for the simulator |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional. Enables wicket push notifications. Generate with `npx web-push generate-vapid-keys` |
| `CRICKET_API_KEY` | Optional. Free key from cricketdata.org. Adds a "Real matches" row on Home with live scores of real games (score only, polled every 16 minutes to stay inside the free 100 calls a day, shared through Postgres). Predictions, chat and Ask stay on the demo match |
| `SIM_BALL_MS` | Demo ball interval, default 2500 |
| `PORT` | Defaults to 3000 (Railway sets it) |

**Admin:** sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Settings then shows the simulator panel (start, pause, reset, skip 10 balls, force a wicket), which calls `POST /api/matches/:id/simulate`. Never commit real credentials; `.env` is git-ignored.

## Android app

`android/` is a small Android project that opens the live site full screen in Chrome (a Trusted Web Activity), so push alerts, voice Ask and the offline cache behave exactly as in the browser. The built debug APK is served by the app itself at `/krikbuzz-live.apk` (Settings shows an install row on Android phones).

```bash
cd android
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ANDROID_HOME=~/Library/Android/sdk ./gradlew assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk ../web/public/krikbuzz-live.apk
```

Install: open `https://<your-app>/krikbuzz-live.apk` on the phone, allow "install unknown apps" for the browser, then open Krikbuzz Live. Requires Android 7 or newer with Chrome. `web/public/.well-known/assetlinks.json` ties the app to the debug signing key so Chrome hides the address bar; a Play Store release would need its own signing key and fingerprint there.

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

## Repo layout

```
shared/   pure cricket logic used by server and web (scoreboard, scorecard, prediction scoring)
server/   Fastify API, WebSocket hub, match simulator, AI layer, Postgres access
web/      React + Vite + Tailwind PWA
scripts/  smoke, load and bot scripts
```
