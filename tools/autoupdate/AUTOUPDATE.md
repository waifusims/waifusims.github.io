# UNI2 leaderboard auto-update

Fully autonomous, read-only refresh pipeline for the UNI2 leaderboard site.

It crawls **only missing data** through the existing `uni2lb` Steamworks tool,
appends it to the persisted dumps, transforms them into the site JSON, validates
the result, and (optionally) publishes to the `live` branch of the site repo.

Everything lives next to the dumps in this directory:

```
autoupdate/
├── AUTOUPDATE.md               this document
├── config.json                 approved boards, steamids, paths, limits
├── manifest.schema.json        format of state/manifest.json
├── refresh.sh                  entrypoint (--dry-run, --no-crawl, ...)
├── refresh.py                  orchestrator: lock -> crawl -> validate -> publish
├── crawl.py                    incremental crawler driver (shells out to ../uni2lb)
├── merge_inputs.py             rebuilds transform inputs from all dump sources
├── validate.py                 transform + dataset assertions
├── publish.sh                  copy -> eslint -> next build -> commit -> push
├── approve_boards.py           human gate for new board families
├── launchd/
│   └── com.waifusims.uni2lb-refresh.plist.template
├── state/
│   ├── manifest.json           what has been dumped (generated)
│   ├── manifest.journal.jsonl  append-only audit trail (generated)
│   ├── last_run.json           result of the last real run (generated)
│   ├── last_validate.json      dataset counts of the last validated run
│   └── staging/                in-flight chunks (empty after success)
└── logs/
    └── refresh-YYYYmmdd-HHMMSS.log   rotated, newest `logs.keep` kept
```

## Architecture

```
                     launchd (daily)  or  ./refresh.sh
                                    │
                          refresh.py (holds flock)
                                    │
        ┌───────────────────────────┼────────────────────────────┐
        ▼                           ▼                            ▼
    crawl.py                 validate.py                    publish.sh
  (manifest-driven)     (merge_inputs.py +                 (only if enabled)
        │                build_ir_json.py)                        │
  ../uni2lb  ── read-only ──►  merged inputs ──►            src/data/uni2/
  fetch_personas.py            ir_data.json /               eslint + next build
        │                     playerbase.json              git commit + push
        ▼                           │                            │
  dump files + manifest      assertions / sanity                ▼
  (never re-fetched)                                 GitHub Pages (live)
```

### Data flow

1. **Crawl** (`crawl.py`)
   - Reads `state/manifest.json` (on the first run it is adopted from the
     existing dumps; no Steam call).
   - Verifies every tracked dump against its committed size + SHA-256. Trailing
     bytes from an interrupted append are truncated, so a retry cannot
     duplicate rows.
   - Probes the allowlisted boards with one read-only `uni2lb find` call.
   - Computes the missing rank ranges per board (`entries` minus covered
     ranges) and downloads at most `chunk_rows` per call, within the per-run
     row/call budgets.
   - Each chunk is staged, parsed and checked (board header present, ranks
     inside the requested range) before it is appended to a per-board
     `refresh_dumps/<board>.txt` and the manifest is updated (file fsynced
     first, then the manifest).  Shared legacy dumps are never appended to.
   - Personas: bounded batches in the exact raw-dump format
     `fetch_personas.py` uses (only ids not already in `names_all_*.json` or
     `names_all_seen.txt`, frozen boards excluded), capped by
     `personas.max_batches_per_run`.
   - Optional UGC profile downloads for `tracked_steamids`, recorded in the
     manifest and never re-downloaded.

2. **Validate** (`validate.py`)
   - `merge_inputs.py` rebuilds the transform inputs in a work directory from
     every source dump of each board: one section per board, legacy entry
     format, rows keyed by rank (later sources win), duplicate steamids
     dropped keeping the better rank.  Originals are never modified.
   - Runs `build_ir_json.py` in that work directory (nothing installed yet).
   - Checks structure and rank continuity, 28 unique characters, combined ==
     sum of character rows, histogram sums, `counts.playerbase == overall +
     RIP tail`, IR ranges, persona coverage, minimum file size, staleness
     warning, and a playerbase-drop guard against the last validated run.
   - Only after every check passes are `ir_data.json` + `playerbase.json`
     installed in the data dir and `state/last_validate.json` written.

3. **Publish** (`publish.sh`, disabled by default)
   - Copies `ir_data.json` + `playerbase.json` into
     `<site_repo>/src/data/uni2/`.
   - Runs `./node_modules/.bin/eslint .` and `./node_modules/.bin/next build`.
   - Commits **only those two files** on `live` and pushes.
   - `.github/workflows/github-pages-build-deploy.yml` deploys the branch.

## Safety invariants

- **Read-only Steam calls only.** The pipeline never calls Upload/Attach/
  Reset/Delete/Set/Store. `uni2lb` itself is documented read-only; this
  pipeline only invokes `find`, range dumps, `ugcfrom` (download), and
  `fetch_personas.py` (GetPlayerSummaries).
- **No re-fetching.** Coverage is per board rank range in the manifest. A rank
  that exists in a dump is never requested again.
- **Allowlist.** `crawl.py` only ever touches board names expanded from
  `config.json` `approved_boards`. New families require `approve_boards.py`.
- **Single instance.** `flock` on `state/refresh.lock` for the whole run; the
  kernel releases it if the process dies. A second run logs `SKIP` and exits 0.
- **Bounded runs.** `chunk_rows`, `max_rows_per_run`, `max_steam_calls_per_run`
  and `min_seconds_between_calls` cap every run.
- **Crash safety.** Manifest updates happen after fsync; a partial append is
  truncated on the next run.
- **Auditability.** Timestamped logs with rotation, plus
  `state/manifest.journal.jsonl` for every appended chunk.

## Config (`config.json`)

| key | meaning |
| --- | --- |
| `paths.data_dir` | directory holding the dumps (`..` = this parent dir) |
| `paths.uni2lb` | the C++ crawler binary |
| `paths.transform_script` / `personas_script` | existing tools |
| `paths.site_repo` / `site_data_dir` | publish target |
| `paths.state_dir` / `logs_dir` | pipeline bookkeeping |
| `approved_boards` | board families the crawler may touch. `{"prefix":"board","from":0,"to":27,"refresh":true}` or `{"name":"data_slot_01","refresh":false}`. `refresh:false` = adopt/verify only, never probe or fetch. |
| `tracked_steamids` | accounts for `users`/UGC downloads |
| `adopt.dumps` | dump files (globs allowed) used to seed the manifest, in precedence order (later, more complete dumps win) |
| `crawl.chunk_rows` | max rows per `uni2lb` range call (Steam caps at 5000) |
| `crawl.max_rows_per_run` / `max_steam_calls_per_run` | per-run budgets |
| `crawl.min_seconds_between_calls` | pacing between Steam calls |
| `crawl.dump_template` | where new board dumps go (`refresh_dumps/{board}.txt`); legacy dumps are never appended to |
| `crawl.personas.enabled` | persona lookups |
| `crawl.personas.max_batches_per_run` | cap on persona batches (100 ids each) per run |
| `crawl.ugc.enabled` / `boards` / `retry_after_days` | optional profile UGC |
| `merge.families` | board range -> transform input file rebuilt by `merge_inputs.py` |
| `validate.*` | thresholds (persona gaps, staleness, drop guard, min bytes) |
| `publish.enabled` | master switch for publish (default **false**) |
| `publish.run_eslint` / `run_build` / `commit` / `push` | per-action switches |
| `publish.require_clean_worktree` | refuse to publish when other changes exist |
| `logs.keep` | number of run logs to retain |

## Manifest

`state/manifest.json` is the incremental ledger; the format is documented in
`manifest.schema.json`. Per board it stores the covered rank ranges and every
source dump; per dump file it stores the committed byte length and SHA-256.

Key properties:

- A board's coverage is a union of rank ranges, so gaps left by deleted
  entries are handled.
- A board can have several sources (legacy dump + refresh dumps). Later
  sources win on duplicate ranks and the merge step dedupes by steamid,
  keeping the better rank.
- `committed_bytes` is the crash-recovery point.
- `boards` only ever contains allowlisted boards.
- `proposals` holds boards seen by a manual probe; they are **not** crawled.
- `ugc` records downloaded profile blobs by `steamid:board`.

Rank coverage is positional: rows inside an already-covered rank are never
re-downloaded (that is the no-re-fetch rule). When ranks shift because players
improve, the merge keeps the best row per player; a deliberate full re-crawl
requires a human to produce a fresh dump and run `--adopt`.

The manifest can always be rebuilt locally with:
`./refresh.sh --adopt` (no Steam, reads the dumps listed in `adopt.dumps`).

## Approving new board families (human step)

New boards are never crawled automatically.

1. Discover (read-only, no rows; requires Steam):
   `python3 autoupdate/approve_boards.py probe 558 600`
   This runs one `uni2lb sweep`, saves the raw output to
   `state/probe_board_558_600.txt`, and records found boards as proposals.
2. Review: `python3 autoupdate/approve_boards.py list`
3. Approve: `python3 autoupdate/approve_boards.py approve 558 560 --yes`
   (edits `config.json`; the scheduled crawl picks it up next run)
   or reject: `python3 autoupdate/approve_boards.py deny 558 600`

Approving a range is a deliberate config edit; nothing in the scheduled
pipeline can widen the allowlist by itself.

## Install / enable the schedule (launchd, macOS)

Requirements: the Mac is awake, the user is logged in, and the **Steam client
is running and logged in** (uni2lb relays through it). The job is a per-user
LaunchAgent, so it runs in the GUI session.

```bash
cd /private/var/folders/kf/7xx3mngd52s32xqyb8ss42vw0000gn/T/opencode/uni2lb

# 1. render the template
sed -e "s|__REFRESH_SH__|$PWD/autoupdate/refresh.sh|g" \
    -e "s|__CONFIG__|$PWD/autoupdate/config.json|g" \
    -e "s|__AUTOUPDATE_DIR__|$PWD/autoupdate|g" \
    -e "s|__LOGS_DIR__|$PWD/autoupdate/logs|g" \
    autoupdate/launchd/com.waifusims.uni2lb-refresh.plist.template \
    > ~/Library/LaunchAgents/com.waifusims.uni2lb-refresh.plist

# 2. load it (runs daily at 09:15 local time)
launchctl bootstrap gui/$UID ~/Library/LaunchAgents/com.waifusims.uni2lb-refresh.plist

# check / trigger / disable / remove
launchctl print gui/$UID/com.waifusims.uni2lb-refresh
launchctl kickstart -k gui/$UID/com.waifusims.uni2lb-refresh
launchctl bootout gui/$UID/com.waifusims.uni2lb-refresh        # disable
rm ~/Library/LaunchAgents/com.waifusims.uni2lb-refresh.plist   # uninstall
```

Change the time in `StartCalendarInterval` and re-bootstrap. launchd fires a
missed interval after wake if the Mac was asleep. `ThrottleInterval` prevents
hammering after an immediate failure.

## Running manually

```bash
./autoupdate/refresh.sh --dry-run          # full plan, zero Steam calls/writes
./autoupdate/refresh.sh --adopt            # rebuild manifest from local dumps
./autoupdate/refresh.sh                    # crawl + validate (+ publish if enabled)
./autoupdate/refresh.sh --no-publish       # never publish this run
./autoupdate/refresh.sh --no-crawl         # transform + validate only
./autoupdate/refresh.sh --publish          # publish even if disabled in config
```

`--dry-run` prints the per-board plan (covered/entries/missing), persona and
UGC plans, and validates the transform in a scratch directory without touching
the working files.

## Failure modes and recovery

| failure | symptom | behavior / recovery |
| --- | --- | --- |
| Steam client closed / logged off | `uni2lb` exits 5, `not logged on` | run fails with `FAIL:`; start Steam and rerun (nothing was written) |
| Steam client momentarily drops during a sweep | `LOGON LOST` in output | probe fails, run aborts; rerun |
| crash/kill mid-append | dump has extra trailing bytes | next run truncates to `committed_bytes` before fetching the same range again |
| dump truncated/edited outside the pipeline | size < committed or SHA mismatch | hard error; restore the dump or review then `--adopt` |
| board shrank (entries deleted) | probe count < covered max | warning only; local data is kept, nothing re-fetched |
| board vanished | `notfound` | warning; local dump kept |
| transform assertion fails | `validate.py` exits nonzero, `FAIL:` line | inspect log; dumps are untouched (transform writes only at the end) |
| playerbase drop > threshold | validation failure | likely a partial crawl; inspect the log, rerun |
| publish: dirty worktree | `worktree has changes outside src/data/uni2` | commit/stash other work, or `--allow-dirty` deliberately |
| publish: eslint/build fails | nonzero, `FAILED rc` step line | data files are copied but not committed; fix and rerun |
| publish: push fails | nonzero | commit stays local; rerun `publish.sh` or push manually |
| two runs overlap | `SKIP: another refresh is already running` | exit 0, second run does nothing |
| no work to do | plan shows 0 chunks | crawl succeeds, validate still runs, publish commits only if data changed |
| disk full | write/append error | run fails; manifest still points at the last committed state |

The pipeline never deletes or rewrites existing dump rows. The only writes to
dumps are appends and truncating uncommitted trailing bytes.

## Security notes

- No Steam credentials are handled: `uni2lb` uses the running Steam client.
- Only read-only Steamworks/Web API endpoints are used.
- Raw Steam responses are persisted untouched; transforms read them later.
- The site repo is untouched unless `publish.enabled` is true (or `--publish`).

## Refresh cadence (agreed policy)
- Leaderboard entries / personas: every scheduled run (cheap: ~190 calls for a full pass).
- Player profiles (`data_slot_01` UGC): at most once a day, run as a separate
  job via `../crawl_profiles.sh` (16 workers, resumable by 5,000-rank chunks,
  keeps decoded fields plus a lossless compact dump of each blob).
- On demand, one player: `../profile_one.sh <steamid64>` (seconds).
- Ad-hoc full refresh for everyone: `../crawl_profiles.sh` (about 2 hours;
  Steam's UGC queue is the limit, more workers do not help past ~11/s).
- The legacy `crawl.ugc` step in crawl.py is superseded by these scripts.
