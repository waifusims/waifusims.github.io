#!/usr/bin/env python3
"""Incremental crawler driver for the UNI2 leaderboard pipeline.

Only shells out to ./uni2lb for data that is MISSING from the persisted dumps:
  * boards are probed (read-only `find`) for their current entry count;
  * only ranks not already covered by the manifest are downloaded, in chunks;
  * every chunk is staged, parsed and verified before it is appended;
  * the manifest is updated after each appended chunk, so a crash resumes
    exactly where it stopped and can never duplicate rows.

`--dry-run` makes no Steam calls and writes nothing: it prints the plan from
the manifest + local dumps.  `--adopt` (local only) rebuilds the manifest from
existing dump files.

Board families not present in config.json `approved_boards` are never
touched.  See approve_boards.py for the human approval workflow.
"""
import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import (BOARD_FIND_RE, STEAMID_RE, Config, Logger, Manifest,  # noqa: E402
                 PipelineError, missing_ranges, parse_dump, ranges_max,
                 ranges_total, utcnow)


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def load_personas_module(cfg):
    spec = importlib.util.spec_from_file_location('uni2lb_fetch_personas',
                                                  cfg.personas_script)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Pacer:
    """Enforces the per-run spacing between Steam calls."""

    def __init__(self, seconds):
        self.seconds = max(0.0, float(seconds))
        self.last = 0.0
        self.calls = 0

    def wait(self):
        if self.calls:
            left = self.seconds - (time.monotonic() - self.last)
            if left > 0:
                time.sleep(left)
        self.last = time.monotonic()
        self.calls += 1


# --------------------------------------------------------------------------
# Steam probes (read-only)
# --------------------------------------------------------------------------
def probe_boards(cfg, names, log):
    """One `uni2lb find` process for all approved boards -> {name: info}."""
    if not names:
        return {}
    cmd = [cfg.uni2lb, 'find'] + names
    log.info('probe: %d board(s) with `%s find`' % (len(names), os.path.basename(cfg.uni2lb)))
    try:
        cp = subprocess.run(cmd, cwd=cfg.data_dir, capture_output=True, text=True,
                            timeout=float(cfg.get('crawl.probe_timeout_seconds', 600)))
    except subprocess.TimeoutExpired:
        raise PipelineError('board probe timed out after %ss' %
                            cfg.get('crawl.probe_timeout_seconds', 600))
    if cp.returncode != 0:
        tail = (cp.stderr or cp.stdout or '').strip().splitlines()[-3:]
        raise PipelineError('board probe failed (uni2lb rc=%d): %s' %
                            (cp.returncode, ' | '.join(tail)))
    out = {}
    for line in cp.stdout.splitlines():
        m = BOARD_FIND_RE.match(line)
        if m:
            out[m.group(1)] = {'entries': int(m.group(2)),
                              'sort': int(m.group(3)), 'display': int(m.group(4))}
            continue
        m = re.match(r'^(\S+) notfound$', line)
        if m:
            out[m.group(1)] = {'notfound': True}
            continue
        m = re.match(r'^(\S+) ERROR$', line)
        if m:
            out[m.group(1)] = {'error': True}
    missing = [n for n in names if n not in out]
    if missing:
        log.warn('probe: no answer for %d board(s): %s' % (len(missing), ', '.join(missing[:5])))
    return out


def fetch_chunk(cfg, board, start, end, log):
    """Download one range, stage it, verify it, return (content, ranks, header)."""
    staging_dir = os.path.join(cfg.state_dir, 'staging')
    os.makedirs(staging_dir, exist_ok=True)
    staging = os.path.join(staging_dir, '%s_%d_%d.txt' % (board, start, end))
    cmd = [cfg.uni2lb, board, str(start), str(end)]
    log.info('  $ %s' % ' '.join(cmd))
    with open(staging, 'wb') as out:
        proc = subprocess.Popen(cmd, cwd=cfg.data_dir, stdout=out,
                                stderr=subprocess.PIPE)
        _, err = proc.communicate()
    if proc.returncode != 0:
        raise PipelineError('%s %d..%d: uni2lb exited %d: %s' % (
            board, start, end, proc.returncode,
            err.decode('utf-8', 'replace').strip()[-500:] or '(no stderr)'))
    parsed = parse_dump(staging)
    info = parsed.get(board)
    if not info or not info['ranks']:
        raise PipelineError('%s %d..%d: no rows returned (staged output kept at %s)' % (
            board, start, end, staging))
    ranks = sorted(info['ranks'])
    if ranks[0] < start or ranks[-1] > end:
        raise PipelineError('%s %d..%d: got ranks outside the requested range (%d..%d)' % (
            board, start, end, ranks[0], ranks[-1]))
    expected = end - start + 1
    if len(ranks) < expected:
        log.warn('%s %d..%d: %d/%d rows (entries deleted while crawling?)' % (
            board, start, end, len(ranks), expected))
    with open(staging, 'rb') as f:
        content = f.read()
    os.remove(staging)
    return content, ranks, info


# --------------------------------------------------------------------------
# planning
# --------------------------------------------------------------------------
def build_plan(cfg, manifest, probed, dry_run, log):
    chunk = max(1, int(cfg.get('crawl.chunk_rows', 5000)))
    rows_budget = int(cfg.get('crawl.max_rows_per_run', 60000))
    calls_budget = int(cfg.get('crawl.max_steam_calls_per_run', 60))
    template = cfg.get('crawl.dump_template', 'refresh_dumps/{board}.txt')
    plan = []
    for name in cfg.allowlist.names(refreshable_only=True):
        known = manifest.boards.get(name)
        info = (probed or {}).get(name)
        entries = None
        if info is not None:
            if info.get('notfound'):
                log.warn('%s: not found on Steam -- keeping the local dump' % name)
            elif info.get('error'):
                log.warn('%s: Steam probe returned an error -- skipped this run' % name)
            else:
                entries = info.get('entries')
        elif known is not None:
            # dry-run: no probe, use the last known count
            entries = known.get('entries')
        ranges = known.get('ranges', []) if known else []
        sources = known.get('sources', []) if known else []
        # New rows always go to a per-board file; the merge step combines all
        # sources, so a shared legacy dump is never appended to again.
        dump = template.format(board=name)
        p = {'board': name, 'dump': dump, 'sources': sources, 'entries': entries,
             'covered': ranges_total(ranges), 'covered_max': ranges_max(ranges),
             'ranges': ranges, 'chunks': [], 'deferred': [], 'missing': 0}
        if entries is None:
            p['status'] = 'unknown'
        else:
            if p['covered_max'] > entries:
                log.warn('%s: Steam reports %d entries but the dump covers up to %d '
                         '(board shrank?) -- keeping local data, nothing re-fetched'
                         % (name, entries, p['covered_max']))
            miss = missing_ranges(ranges, entries)
            p['missing'] = ranges_total(miss)
            for a, b in miss:
                s = a
                while s <= b:
                    e = min(b, s + chunk - 1)
                    p['chunks'].append([s, e])
                    s = e + 1
            p['status'] = 'ok'
        plan.append(p)

    # Per-run budget: never exceed max rows / max Steam calls.
    for p in plan:
        kept = []
        for s, e in p['chunks']:
            n = e - s + 1
            if rows_budget <= 0 or calls_budget <= 0:
                p['deferred'].append([s, e])
                continue
            take = min(n, rows_budget)
            kept.append([s, s + take - 1])
            rows_budget -= take
            calls_budget -= 1
            if take < n:
                p['deferred'].append([s + take, e])
        p['chunks'] = kept
    return plan


def print_plan(cfg, plan, manifest, dry_run, log, verbose=False):
    to_fetch = sum(e - s + 1 for p in plan for s, e in p['chunks'])
    calls = sum(len(p['chunks']) for p in plan)
    deferred = sum(e - s + 1 for p in plan for s, e in p['deferred'])
    unknown = [p['board'] for p in plan if p['status'] == 'unknown']
    no_work = [p for p in plan if p['status'] == 'ok' and not p['chunks']]
    log.raw('')
    log.raw('PLAN%s' % (' (dry-run)' if dry_run else ''))
    log.raw('  data dir : %s' % cfg.data_dir)
    log.raw('  manifest : %s (%s)' % (
        manifest.path,
        '%d boards / %d files' % (len(manifest.boards), len(manifest.files))
        if manifest.exists() else 'missing -- would be adopted from local dumps'))
    log.raw('  approved : %s' % cfg.allowlist.describe())
    if dry_run:
        log.raw('  probe    : would run `uni2lb find` for %d board(s) first'
                % len(cfg.allowlist.names(refreshable_only=True)))
    for p in plan:
        if p['status'] == 'unknown' or p['chunks'] or p['deferred'] or verbose:
            log.raw('  %-12s src=%-34s covered=%-6d entries=%-6s missing=%-5d fetch=%s%s' % (
                p['board'], ('+'.join(p['sources']) or '-')[:34], p['covered'],
                p['entries'] if p['entries'] is not None else '?',
                p['missing'],
                ','.join('%d..%d' % (s, e) for s, e in p['chunks']) or '-',
                (' deferred=%d rows' % sum(e - s + 1 for s, e in p['deferred']))
                if p['deferred'] else ''))
    if no_work and not verbose:
        log.raw('  ... %d more board(s) fully covered (no work)' % len(no_work))
    if unknown:
        log.raw('  %d board(s) have no local dump yet: %s' % (
            len(unknown), ', '.join(unknown[:8]) + (' ...' if len(unknown) > 8 else '')))
    log.raw('  fetch    : %d chunk(s), %d row(s), %d deferred'
            % (calls, to_fetch, deferred))
    log.raw('')


# --------------------------------------------------------------------------
# execution
# --------------------------------------------------------------------------
def execute_chunks(cfg, manifest, plan, log):
    tasks = [(p['board'], p['dump'], s, e) for p in plan for s, e in p['chunks']]
    if not tasks:
        log.info('crawl: nothing to fetch')
        return {'rows': 0, 'calls': 0, 'chunks': 0}
    pacer = Pacer(cfg.get('crawl.min_seconds_between_calls', 2.0))
    rows = 0
    for board, dump, s, e in tasks:
        pacer.wait()
        content, ranks, info = fetch_chunk(cfg, board, s, e, log)
        entries = max(int(info['entries']), ranks[-1])
        manifest.append_chunk(board, dump, content, ranks, entries,
                              info['sort'], info['display'])
        manifest.save()   # commit point: file fsynced, coverage recorded
        rows += len(ranks)
        log.info('  appended %d row(s) %s ranks %d..%d -> %s'
                 % (len(ranks), board, ranks[0], ranks[-1], dump))
    return {'rows': rows, 'calls': len(tasks), 'chunks': len(tasks)}


def persona_step(cfg, manifest, log, dry_run, enabled):
    if not enabled or not cfg.get('crawl.personas.enabled', True):
        log.info('personas: disabled')
        return 0
    if not os.path.exists(cfg.personas_script):
        raise PipelineError('personas script not found: %s' % cfg.personas_script)
    mod = load_personas_module(cfg)
    all_ids = set(mod.playerbase_ids())
    for name, b in manifest.boards.items():
        if not cfg.allowlist.is_refreshable(name):
            continue                      # frozen boards: adopt/verify only
        for rel in b.get('sources', []):
            path = os.path.join(cfg.data_dir, rel)
            if not os.path.exists(path):
                continue
            with open(path, 'r', encoding='utf-8', errors='replace') as f:
                for line in f:
                    m = STEAMID_RE.search(line)
                    if m:
                        all_ids.add(m.group(1))
    have = set(mod.covered_ids())
    want = sorted(all_ids - have)
    max_batches = max(0, int(cfg.get('crawl.personas.max_batches_per_run', 20)))
    log.info('personas: %d playerbase id(s), %d covered, %d to fetch'
             % (len(all_ids), len(all_ids & have), len(want)))
    if dry_run:
        planned = min(len(want), max_batches * 100)
        log.info('personas: would fetch %d id(s) now, %d deferred (cap %d batches)'
                 % (planned, len(want) - planned, max_batches))
        return 0
    if not want:
        return 0

    # Bounded batches in the exact raw-dump format fetch_personas.py uses;
    # covered ids (dumps + names_all_seen.txt) are never requested again.
    batches = [want[i:i + 100] for i in range(0, len(want), 100)]
    deferred = sum(len(b) for b in batches[max_batches:])
    idx = mod.next_index()
    fetched = 0
    for batch in batches[:max_batches]:
        data = None
        for attempt in range(5):
            try:
                data = mod.fetch(batch)
                break
            except Exception as exc:  # noqa: BLE001 - network retries
                log.warn('persona batch retry %d: %s' % (attempt + 1, exc))
                time.sleep(5 * (attempt + 1))
        if data is None:
            raise PipelineError('persona fetch failed for batch starting %s' % batch[0])
        idx += 1
        name = 'names_all_ids_%03d.json' % idx
        with open(os.path.join(cfg.data_dir, name), 'w', encoding='utf-8') as f:
            json.dump(data, f)
        with open(os.path.join(cfg.data_dir, mod.SEEN), 'a', encoding='utf-8') as f:
            f.write('\n'.join(batch) + '\n')
        got = len(data.get('response', {}).get('players', []))
        fetched += len(batch)
        log.info('  %s %d/%d players' % (name, got, len(batch)))
        time.sleep(mod.SLEEP)
    if deferred:
        log.info('personas: %d id(s) deferred to the next run (cap %d batches)'
                 % (deferred, max_batches))
    manifest.data['personas'] = {
        'last_run': utcnow(),
        'playerbase_ids': len(all_ids),
        'covered_ids': len(set(mod.covered_ids()) & all_ids),
    }
    return fetched


def ugc_step(cfg, manifest, log, dry_run, enabled):
    if not enabled or not cfg.get('crawl.ugc.enabled', False):
        log.info('ugc: disabled')
        return 0
    retry_days = float(cfg.get('crawl.ugc.retry_after_days', 7))
    tasks = []
    for sid in cfg.get('tracked_steamids', []):
        for board in cfg.get('crawl.ugc.boards', []):
            key = '%s:%s' % (sid, board)
            rec = manifest.ugc.get(key)
            if rec:
                if rec.get('status') == 'saved' and os.path.exists(
                        os.path.join(cfg.data_dir, rec.get('file', ''))):
                    continue
                age = time.time() - float(rec.get('fetched_at_ts', 0))
                if age < retry_days * 86400:
                    continue
            tasks.append((key, sid, board))
    log.info('ugc: %d download(s) planned' % len(tasks))
    if dry_run:
        return 0
    pacer = Pacer(cfg.get('crawl.min_seconds_between_calls', 2.0))
    for key, sid, board in tasks:
        pacer.wait()
        log.info('  $ %s ugcfrom %s %s' % (cfg.uni2lb, sid, board))
        cp = subprocess.run([cfg.uni2lb, 'ugcfrom', sid, board],
                            cwd=cfg.data_dir, capture_output=True, text=True,
                            timeout=float(cfg.get('crawl.ugc.timeout_seconds', 300)))
        out = cp.stdout
        log.raw(out.rstrip())
        m = re.search(r'saved (ugc_\d+\.bin) bytes=(\d+)', out)
        rec = {'fetched_at': utcnow(), 'fetched_at_ts': time.time()}
        if m:
            rec.update(status='saved', file=m.group(1), bytes=int(m.group(2)))
        else:
            rec['status'] = 'no_ugc'
            rec['reason'] = ('uni2lb rc=%d' % cp.returncode) if cp.returncode else 'no UGC on entry'
        manifest.ugc[key] = rec
        manifest.save()
        if cp.returncode != 0:
            log.warn('ugc %s: uni2lb exited %d' % (key, cp.returncode))
    return len(tasks)


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--config', default=os.path.join(
        os.path.dirname(os.path.abspath(__file__)), 'config.json'))
    ap.add_argument('--dry-run', action='store_true',
                    help='plan only: no Steam calls, no writes')
    ap.add_argument('--adopt', action='store_true',
                    help='rebuild the manifest from existing local dumps (no Steam)')
    ap.add_argument('--no-personas', action='store_true')
    ap.add_argument('--no-ugc', action='store_true')
    ap.add_argument('--verbose', action='store_true')
    args = ap.parse_args(argv)

    cfg = Config(args.config)
    log = Logger()
    try:
        os.chdir(cfg.data_dir)
        manifest = Manifest(cfg)
        first = not manifest.exists()
        if args.adopt or first:
            manifest.adopt_dumps(log)
            if args.dry_run:
                log.info('adoption is in-memory only (dry-run writes nothing)')
            else:
                manifest.save()
        if args.adopt:
            # Maintenance action: adopt from local dumps and stop.  Never
            # probe or fetch in the same invocation.
            log.info('adopt done: %d board(s), %d dump file(s); no Steam calls'
                     % (len(manifest.boards), len(manifest.files)))
            return 0
        if not args.dry_run:
            manifest.verify_files(repair_trailing=True, logger=log)

        boards = cfg.allowlist.names(refreshable_only=True)
        log.info('allowlist: %d refreshable board(s): %s'
                 % (len(boards), cfg.allowlist.describe()))
        probed = None if args.dry_run else probe_boards(cfg, boards, log)
        plan = build_plan(cfg, manifest, probed, args.dry_run, log)
        print_plan(cfg, plan, manifest, args.dry_run, log, verbose=args.verbose)

        if args.dry_run:
            persona_step(cfg, manifest, log, dry_run=True, enabled=not args.no_personas)
            ugc_step(cfg, manifest, log, dry_run=True, enabled=not args.no_ugc)
            log.info('dry-run: no Steam calls made, no files written')
            return 0

        stats = execute_chunks(cfg, manifest, plan, log)
        manifest.save()
        new_personas = persona_step(cfg, manifest, log, False, not args.no_personas)
        ugc = ugc_step(cfg, manifest, log, False, not args.no_ugc)
        manifest.save()
        log.info('crawl done: %d row(s) in %d call(s), %d persona id(s), %d ugc call(s)'
                 % (stats['rows'], stats['calls'], new_personas, ugc))
        return 0
    except PipelineError as exc:
        log.error('FAIL: %s' % exc)
        return 1


if __name__ == '__main__':
    sys.exit(main())
