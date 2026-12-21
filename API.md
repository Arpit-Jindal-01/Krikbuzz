# API

JSON everywhere. Errors are always `{ "error": "<message>", "code": "<machine_code>" }`.
Auth is `Authorization: Bearer <token>` from signup/login.

## REST

| Method & path | Auth | Notes |
|---|---|---|
| `GET /api/health` | none | `{status:"ok"}` |
| `POST /api/auth/signup` | none | `{email,password,name}` → `201 {token,user}`. Role is always `fan`. `409 email_taken` |
| `POST /api/auth/login` | none | `{email,password}` → `{token,user}`. `401 invalid_credentials` |
| `GET /api/me` | user | `{user}` |
| `PATCH /api/me` | user | `{name}` → `{user}` |
| `GET /api/me/stats` | user | points, rank, accuracy, matches, streak, history (10), achievements |
| `GET /api/matches` | none | `{matches:[...]}` live first |
| `GET /api/matches/:id` | none | `{match, squads}` |
| `GET /api/matches/:id/balls?since=N` | none | `{balls:[...]}` every ball with `seq > N`, ascending. `400 invalid_since` |
| `POST /api/matches/:id/predictions` | user | `{innings,over,bucket:"0-5"\|"6-10"\|"11+"}` → `201`. `409` duplicate, `423 prediction_locked`, `400 not_upcoming_over` |
| `GET /api/matches/:id/predictions/me` | user | `{predictions,totals}` |
| `GET /api/matches/:id/leaderboard` | optional | `{top[20], me, total}` |
| `GET /api/matches/:id/crowd` | none | split is hidden while the over is open, shown after lock |
| `POST /api/matches/:id/chat` | user | `{text}` ≤ 280 chars → `201 {message}`. `429 rate_limited` (5 per 10 s, `Retry-After`), `422 message_blocked` |
| `GET /api/matches/:id/chat?before=&limit=` | none | `{messages}` oldest first |
| `POST /api/matches/:id/react` | user | `{kind:"fire"\|"bolt"\|"wow", n?:1-20}` → `202` |
| `POST /api/matches/:id/ask` | user | `{question}` ≤ 300 chars → `{answer, receipts:[seq], refused, source:"ai"\|"template", tool}`. `429` after 8/min |
| `GET /api/matches/:id/summary` | none | `{summaries:[{cycle,innings,headline,highlights:[{kind,text,receipts,source}]}]}` for finished innings |
| `GET /api/push/key` | none | `{enabled, publicKey}` |
| `POST /api/push/subscribe` | user | browser PushSubscription JSON → `201`. `503` if push is not configured |
| `POST /api/push/unsubscribe` | user | `{endpoint}` |
| `POST /api/matches/:id/simulate` | admin | `{action:"start"\|"pause"\|"reset"}`, `{balls:1-100}` or `{force:"wicket"}`. `401` no token, `403` fan |

## WebSocket `/ws?matchId=<id>&since=<seq>`

Anonymous, read-only. Missed balls (`seq > since`) are replayed in order, then live messages follow. Every message has a `type`.

| `type` | Payload |
|---|---|
| `hello` | `{matchId, lastSeq, viewers, serverTime}` |
| `ball` | `{seq, matchId, cycle, innings, over, ballInOver, legal, batter, nonStriker, bowler, runsBat, extras, extraType, wicket:{kind,playerOut,fielder?}\|null, score:{runs,wkts,overs,rr,target?,runsNeeded?,ballsLeft?,rrr?,complete}, commentary:{en,hi,hinglish,source}\|null, ts}` — `seq` strictly increasing, never reset |
| `commentary` | `{seq, en, hi, hinglish, source}` AI upgrade of an earlier ball |
| `phase` | `{cycle, innings, over, state:"open"\|"locked"\|"void", closesAt}` prediction window |
| `prediction_scored` | `{userId, innings, over, cycle, bucket, points, actual, resultBucket}` |
| `leaderboard` | `{top:[...]}` top 20 |
| `chat` | `{id, matchId, userId, name, text, ts}` |
| `reactions` | `{matchId, fire, bolt, wow}` deltas, at most once a second |
| `summary` | `{matchId, cycle, innings}` an innings summary is ready (fetch `/summary`) |
| `presence` | `{count}` |
| `error` | `{code, error}` e.g. `match_not_found`, `invalid_since` |

Client message: `{type:"ping", t}` → `{type:"pong", t, s}`.
