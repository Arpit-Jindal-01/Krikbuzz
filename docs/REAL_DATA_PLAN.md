# Real cricket data plan (CricAPI / CricketData.org free plan)

## What is real today
| Area | Source | Notes |
|---|---|---|
| Home "Matches" cards | CricAPI `currentMatches` | live / completed / upcoming come from the provider flags (`matchStarted`, `matchEnded`). Polled every 30 min, shared via Postgres. |
| Schedule | CricAPI `currentMatches` (upcoming subset) | refreshed every 2 h. |
| Real scorecard | CricAPI `match_scorecard` | fetched on open, cached 10 min (live) / 6 h (done). |
| Team flags/logos | CricAPI `teamInfo.img` | shown whole inside the circle; initials fallback on error. |
| News | BBC Sport cricket RSS | 20 min cache, links to the publisher. |
| Users, chat, predictions, fan points | This app | never fabricated. |

## What is NOT real: the DEMO DATA match
The "Krikbuzz Cup" match is a simulator (real team names, simulated balls and players). It is labelled **DEMO DATA** everywhere
and is never mixed into the real-match cards. Points table, graphs, key stats, commentary and predictions run on it so the
product can be used at any hour.

## What the free plan cannot provide (needs a paid provider)
- Ball-by-ball commentary for real matches
- Player profiles, career/format stats, recent form
- Licensed player photographs (the app shows initials avatars; no scraped or AI images are used)
- Squads, announced playing XIs, substitutes
- Rankings, series statistics, official competition metadata and standings
- More than 100 API calls a day

## Provider shortlist to evaluate (needs the owner's decision: cost and image licence)
1. Sportmonks Cricket API: ball-by-ball, lineups, player images, team logos on paid tiers.
2. Sportradar Cricket: enterprise coverage and licensing; highest cost.
3. CricAPI paid tiers: smallest change (same normalizer), check which endpoints and images are included.

## Target architecture (when a provider is chosen)
`provider adapter` -> `normalized models (Match, Team, Player, Squad, Innings, Ball)` -> Postgres cache -> `/api/*` -> web.
The web only reads normalized models. Secrets stay in Railway env vars. Real matches stream over the existing WebSocket
hub; if the provider is REST-only, poll and cache rather than pretending to push.

## Status vocabulary
LIVE, UPCOMING, COMPLETED, DATA DELAYED (real data older than 90 minutes), UNAVAILABLE, DEMO DATA.
