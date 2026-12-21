# TODO

## UNI2 site

### Route restructure (real Next routes + query params)
- `/uni2` redirects to `/uni2/leaderboards`.
- `/uni2/leaderboards` without a `board` query param hits the default board.
- `/uni2/player?id=…`, `/uni2/leaderboards?board=…`, `/uni2/statistics`.
- Keep `not-found.tsx` as fallback; legacy `/uni2/ir/?board=` redirects onto the new routes.
- Works in `next dev` and on GitHub Pages (extensionless `route.html`).

### MAJOR: autonomous data updates (before going live)
Fully autonomous scrape -> transform -> publish pipeline that can run on a schedule.

- Crawler layer (read-only Steam):
  - `uni2lb` queries + `fetch_personas.py`, driven by a manifest of what was
    already dumped so re-runs only fetch new boards/ranges/ids.
  - Persist raw dumps first (never re-fetch dumped data); crawl only the
    approved board families, never mutating Steam calls.
- Transform layer: `build_ir_json.py` -> `ir_data.json` / `playerbase.json`,
  with the count/rank assertions as a hard gate.
- Validate + publish: copy outputs to `src/data/uni2`, run eslint + next build,
  commit and push to `live` (GitHub Pages workflow deploys).
- Scheduler: launchd agent (or cron) on a machine with a logged-in Steam
  client (CI runners cannot hold the Steam session), plus a lockfile so runs
  never overlap; log rotation and a failure alert.
- Guardrails: per-run rate limits, no new-board crawling without approval,
  deterministic output (no timestamps that churn the diff), and a dry-run mode.
- Optional: separate always-online runner (self-hosted GitHub Actions) for
  fully hands-off operation.

### Active-player stats (needs profiles_full crawl)
Source: `profiles_index.jsonl` (SteamID, Updated epoch, last match UTC, blob).
- Player profile page: "Last active" (from Updated) and "Last ranked match"
  (from the most recent ranked game time in the match history).
- Overall "active ranked players" count = players whose last match is within
  30 days.
- Per-character "active ranked players" counts.
- Alternate rank/percentile stats computed against active player counts
  (toggle alongside the existing all-time-total stats).
- Character usage statistics restricted to active ranked players.
- "Active players only" toggles, with a tooltip defining active players
  (ranked match within the last 30 days):
  - IR distribution chart (right-aligned in the legend row).
  - Character Popularity table.
  - Leaderboards page, applying to every board and graph there.
  Needs the active-only histogram bins and per-character active counts from
  the transform.

### Other
- Statistics page: character popularity displays
  - What % of players plays each character
  - What % of rankings each character accounts for
- Profile data mining: the `data_slot_01` profile blob carries much more than
  Updated / last match (e.g. the match-count, win-rate, streak and total
  figures previously supplied). The crawler now keeps a lossless compact dump
  of every blob; decode these fields from PROFILE_FORMAT.md and surface them.

- Selective profile refresh: re-pull profiles only for players with recent board
  activity / last match within 30 days (a few thousand accounts, minutes)
  instead of the full 12.3 GB set; reconcile last-match from authoritative
  sources only (never login or replay-upload times).
- Crawler: replace append + merge with an upsert snapshot store keyed by
  SteamID (one row per player per board), removing the merge stage.
- Data/UI: slim ranked rows to `steamid` and join the persona once (stop
  duplicating name/avatar in every row).
