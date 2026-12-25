# Architecture

## System diagram

```mermaid
flowchart LR
  Sim["Match simulator<br/>1 ball every 2.5 s"] -->|"append in one transaction"| PG[("Postgres")]
  PG -->|"after commit"| Bus["Bus<br/>memory, or Redis pub/sub"]
  Bus --> Hub["WebSocket hub<br/>ring buffer: 600 balls"]
  Hub -->|"/ws?matchId&since"| Web["React PWA / Android WebView"]
  Web -->|"REST /api"| API["Fastify API"]
  API --> PG
  API -->|"chat, reactions"| Bus
  API -->|"route, reword, moderate"| LLM["LLM: Groq or Gemini<br/>optional"]
  LLM -.->|"validated lines, written ahead"| Bank["Commentary line bank<br/>saved in Postgres"]
  Bank -->|"filled with each ball's facts"| Sim
  PG -->|"replay older than the buffer"| Hub
```

One Node process serves the REST API, the WebSocket hub, the simulator and the built web app. State that must survive restarts lives in Postgres; everything else (ring buffer, rate-limit windows, answer cache) is a cache that can be lost safely.

## Data model

```mermaid
erDiagram
  teams ||--o{ players : has
  teams ||--o{ matches : "plays in"
  matches ||--o{ balls : "seq 1..n"
  matches ||--o{ predictions : receives
  matches ||--o{ chat_messages : has
  matches ||--o{ summaries : "one per innings"
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : writes
  users ||--o{ push_subscriptions : registers
  users ||--o{ chat_reactions : gives
  chat_messages ||--o{ chat_reactions : gets
  matches {
    text id PK
    int last_seq "row-locked counter"
    int cycle "demo loop number"
    jsonb config
  }
  balls {
    text match_id PK
    int seq PK
    int cycle
    smallint innings
    smallint over
    boolean legal
    smallint runs_bat
    smallint extras
    text wicket_kind
    jsonb score "scoreboard after this ball"
    jsonb commentary "en, hi, hinglish, source"
  }
  predictions {
    text match_id
    uuid user_id
    int cycle
    smallint innings
    smallint over
    text bucket "0-5, 6-10, 11+"
    int points "null until scored"
  }
  users {
    uuid id PK
    text email UK
    text password_hash
    text role "fan or admin"
  }
```

The rules that matter are enforced by the database, not only by code:

- `balls` has primary key `(match_id, seq)`, so a sequence number can never repeat within a match.
- `predictions` is unique on `(match_id, user_id, cycle, innings, over)`, so two simultaneous requests cannot both succeed.
- `cycle` separates each loop of the demo match. `seq` keeps rising across loops, so replay still works when a new match starts.
- `kv` (not drawn) is a small cache table for provider data such as real scores and player photos.

## Trade-offs

| Decision | Why | What it costs |
|---|---|---|
| One Node process for API, hub and simulator | Simple to run on a free tier, no network hop between a ball and its fan-out | One process is a single point of failure. The Redis bus and leader lock are the way out |
| Commit first, broadcast second | A fan never sees a ball that is not in the database, so replay always matches | Adds one database write to every ball's latency |
| Row lock to allocate `seq` | Gapless and ordered even with concurrent writers | Writes to one match are serial. Fine at one ball per 2.5 s |
| Scoreboard snapshot stored on each ball | Any ball renders without recomputing the innings | Repeated data in every row |
| AI lines written ahead per kind of ball, not per ball | Every ball gets AI wording instantly, on a free quota | Lines repeat over time and cannot refer to the match situation |
| LLM picks a tool, code computes | It cannot invent a number | Only questions covered by the nine tools are answered |
| In-memory rate limits | Fast, no extra service | Per instance, and reset on restart |
| Bearer token in a 7-day JWT | Stateless and matches the contract | No server-side revocation before it expires |

## 1. How does reconnect replay work?

**The contract:** every ball carries a `seq` that is unique, gapless and strictly increasing per match. The client only needs to remember the last `seq` it applied.

**Producing seq without gaps.** `appendBall` runs one transaction: `UPDATE matches SET last_seq = last_seq + 1 ... RETURNING` takes a row lock (so concurrent writers serialise), the ball is inserted with that seq and a scoreboard snapshot, then the transaction commits. Only **after commit** is the ball published to the bus. A ball that was never committed is never broadcast, and a committed ball is always in the table.

**Joining and catching up.** A client connects to `/ws?matchId=demo&since=<lastSeq>`. The hub:

1. adds the socket to the room first, so nothing published from now on can be missed (live messages are queued for this client);
2. replays every ball with `seq > since`, in order, from the in-memory ring buffer (last 600 balls) or, if the client was away longer, from Postgres in pages;
3. flushes the queue, **skipping any seq already delivered**, then switches to straight live delivery.

Step 1 before step 2 is what removes the race between "replay finished" and "new ball arrived". The dedupe in step 3 handles the overlap. The client also ignores any `seq <= lastSeq`, so a duplicate can never be applied twice.

**The same data over REST.** `GET /api/matches/:id/balls?since=N` returns the same balls, so the first page load (and a client whose WebSocket is blocked) uses the identical logic. The web app hydrates over REST, then opens the socket with `since` set to the last seq it holds.

**Slow or dead clients.** If a socket's send buffer passes 1 MB the server drops it. The client reconnects with its `since` and catches up, so a slow phone cannot hold server memory or slow anyone else. Heartbeats terminate half-open connections.

**Client side.** Exponential backoff with jitter, offline banner ("Connection interrupted..."), and a "You're back!" banner on recovery. Replayed balls update the scoreboard but do not fire celebrations; instead a recap card summarises what was missed. The app also saves the last ball that was actually on screen, so the same recap appears after visiting a screen without the score or reopening the app. A forced 8 s outage in the browser showed 4 missed balls recovered with no gap and no duplicate. The load script (`scripts/load.mjs`) checks the same thing at scale: 50 fans, some dropping and reconnecting, zero gaps and zero duplicates, p95 delivery under 300 ms on the live deployment.

**Tested:** `hub.test.ts` (fan-out to 25 sockets, replay from ring and from DB, `since` validation), `balls.test.ts` (gapless seq under concurrent appends), `match.test.ts` (client merge of replay and live balls).

## 2. How is the AI stopped from inventing stats?

The model is never asked to know cricket. It is given a tiny, closed job and its output is checked by code.

**Ask the match**
1. **Route, don't answer.** The model only picks one of nine fixed tools (`current_score`, `top_scorer`, `wickets_by`, `runs_in_over`, `strike_rate`, `economy`, `partnership`, `last_n_balls`, `boundary_count`) or `none`. Its arguments are whitelisted (player string, over number, innings 1 or 2, n). Anything else is rejected.
2. **Compute in code.** The tool is plain TypeScript over this match's balls, using the same scoreboard/scorecard functions the UI uses. It returns the facts, a template sentence, and the ball `seq`s it used (the "receipts" shown in the app).
3. **Optional rewording, then a post-check.** The model may reword the template using only the facts. Every number in its sentence must appear in the facts, and every person's name must be in the facts (a real player who is not in the facts, or an unknown capitalised name, is rejected). If either check fails, the template sentence is shown instead.
4. **Out of scope is refused.** General cricket knowledge, other competitions, forecasts, chit-chat and prompt injection all route to `none` and get a fixed refusal. There is deliberately no win-probability tool, so "who will win" is refused rather than guessed. (The estimate on the Live tab is a plain formula in the web app, labelled as an estimate, and is never given to the AI.)
5. **Fails safe.** If the AI is off, slow (2 s timeout) or returns junk, a keyword router and the template answers produce the same kind of response. Question text is passed as JSON data with an explicit "untrusted" instruction, and it cannot widen the tool list.

**Commentary.** The free tier allows about 100 requests a day per model and the demo bowls about 34,000 balls a day, so one call per ball is impossible. Instead the LLM is asked once per *kind* of ball (dot, four, caught, wide...) for a set of lines with placeholders such as `{batter}`, `{bowler}` and `{runs}`. Each ball picks a line for its kind and fills it from its own record inside the same transaction, so the feed never waits for AI. A line enters the bank only if code accepts it: both players must be named by placeholder, no digits or real names, no other event claimed, and none of a list of details a ball record does not contain (shot, field position, delivery type). It is checked again when filled. The denylist is strongest for English and Hinglish; Hindi has a shorter one. Balls with no accepted line use our own template. Wickets may also get a one-off rewrite, within a small daily cap, when someone joined recently.

**Moderation.** Local rules run first (English and Hinglish, obfuscation-aware). The model can only add a block, within 1.5 s; if it is down, the local verdict stands.

**Proof:** `ask.test.ts` and `commentary.test.ts` include a model that returns an invented "99 runs", an invented player and an invented "50th boundary", and assert the template is used instead.

## 3. What breaks first at 100,000 fans?

In the order I would expect to hit them:

1. **Reconnect storms and replay queries.** A server restart or network blip disconnects everyone at once, then 100k clients reconnect together and each asks for a replay. The ring buffer absorbs short gaps without touching Postgres, but clients that were away longer fall back to `balls WHERE seq > $since`, which would be a thundering herd on the database. *Mitigations:* client jitter already spreads reconnects; add a bounded concurrency on DB replays with a short-lived shared cache keyed by `since`, serve replays from a CDN-cacheable REST page, and send a "refetch snapshot" hint for clients far behind instead of replaying hundreds of balls.
2. **Chat writes.** One INSERT per message into one table is fine at hundreds per second but not at tens of thousands. *Mitigations:* batch writes through a queue, broadcast first and persist asynchronously, shard or partition by match, and keep only recent history hot. The per-user limit (5 / 10 s) already caps each fan, and the reaction aggregator turns millions of taps into one broadcast per second per match.
3. **Sockets per node.** One Node process can hold tens of thousands of idle sockets, not 100k with fan-out latency guarantees, and the in-memory bus only reaches this process. *Mitigations:* run several nodes behind a load balancer, swap `MemoryBus` for Redis pub/sub (the `Bus` interface is the seam and is already used everywhere), and serialise each ball once per node so fan-out cost is one `JSON.stringify` plus N `send`s. Rate-limit windows and the answer cache are also per-node today and would move to Redis.
4. **LLM limits.** Free quotas run out long before the CPU does. Commentary does not depend on them, because the line bank costs the same for one fan or a million. Half of each model's daily requests are reserved for Ask and moderation, background jobs have their own daily caps, a 429 pauses that model for as long as the provider asks, and a second model takes over. When everything is spent, wording degrades but numbers do not. At this scale Ask and moderation would need a paid quota; Ask answers are already cached by `(question, lastSeq)`.
5. **Postgres connections and the single-writer row lock.** Appending takes a row lock per match. That is correct (it gives gapless seq) and cheap for one ball per 2.5 s, but each node needs a bounded pool and read replicas for the REST endpoints.

**What I measured:** 50 concurrent fans on the live Railway deployment: p95 delivery 291 ms, 0 gaps, 0 duplicates across reconnects. That says nothing about 100k; the list above is a reasoned order of failure, not a benchmark.
