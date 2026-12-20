#!/usr/bin/env python3
"""Transform + validate step.

Builds a work directory with the merged transform inputs (see
merge_inputs.py), runs build_ir_json.py there, and checks the produced
datasets:
  * structural: every board present, 28 characters, rank order/duplicates;
  * consistency: playerbase == overall rows + RIP tail, histogram sums,
    combined == sum of character rows, playerbase.json agrees with counts;
  * sanity: IR range, missing personas, minimum file size, no big drop vs the
    previous validated run, stale-input warning.

`--dry-run` stops before installing anything: the working directory is not
modified.  A normal run installs ir_data.json + playerbase.json only after all
checks pass.
"""
import argparse
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import (Config, Logger, Manifest, PipelineError,  # noqa: E402
                 atomic_write_json, load_json, sha256_file, utcnow)
from merge_inputs import materialize  # noqa: E402

DEFAULT_INPUT_GLOBS = [
    'harvest_ir.txt',
    'names_*_ids_*.json',
    'rip_*.txt',
    'zohar_probe.txt',
    'profile_boards_480_502.txt',
    'data_slot_01.txt',
    'sweep_0_300.txt',
    'playerbase.json',
]


def check(cond, msg):
    if not cond:
        raise PipelineError(msg)


# --------------------------------------------------------------------------
# work directory
# --------------------------------------------------------------------------
def prepare_workdir(cfg, log):
    workdir = tempfile.mkdtemp(prefix='uni2lb-validate-')
    manifest = Manifest(cfg) if os.path.exists(cfg.manifest_path) else None
    if manifest is not None:
        materialize(cfg, manifest, workdir, log)
    else:
        log.warn('no manifest: transform inputs are used as-is '
                 '(refresh dumps are not merged; run crawl.py --adopt)')
    linked = 0
    for pat in cfg.get('validate.input_globs', DEFAULT_INPUT_GLOBS):
        for src in sorted(glob.glob(os.path.join(cfg.data_dir, pat))):
            if not os.path.isfile(src):
                continue
            name = os.path.basename(src)
            if name == 'ir_data.json':
                continue
            dst = os.path.join(workdir, name)
            if os.path.exists(dst):
                continue                      # merged output already written
            if name == 'playerbase.json':
                shutil.copy2(src, dst)         # transform rewrites it: keep the real one safe
            else:
                os.symlink(os.path.abspath(src), dst)
            linked += 1
    log.info('workdir: %s (%d linked input(s))' % (workdir, linked))
    return workdir


def run_transform(cfg, workdir, log):
    log.info('transform: %s (cwd=%s)' % (os.path.basename(cfg.transform_script), workdir))
    try:
        cp = subprocess.run([sys.executable, cfg.transform_script], cwd=workdir,
                            capture_output=True, text=True, timeout=900)
    except subprocess.TimeoutExpired:
        raise PipelineError('transform timed out after 900s')
    for line in cp.stdout.splitlines():
        log.raw('  ' + line)
    if cp.stderr.strip():
        for line in cp.stderr.strip().splitlines():
            log.raw('  ! ' + line)
    if cp.returncode != 0:
        raise PipelineError('transform exited %d' % cp.returncode)


# --------------------------------------------------------------------------
# checks
# --------------------------------------------------------------------------
def check_rows(rows, where, log, entries=None, start_at_one=True):
    check(isinstance(rows, list) and rows, '%s: no rows' % where)
    seen, prev = set(), 0
    for r in rows:
        rk = r.get('rank')
        sid = str(r.get('steamid', ''))
        check(isinstance(rk, int) and rk >= 1, '%s: bad rank %r' % (where, rk))
        check(rk > prev, '%s: rank %d is not strictly increasing' % (where, rk))
        check(re.fullmatch(r'\d{17}', sid), '%s: bad steamid %r' % (where, sid))
        check(sid not in seen, '%s: duplicate steamid %s' % (where, sid))
        seen.add(sid)
        prev = rk
    if start_at_one:
        check(rows[0]['rank'] == 1, '%s: first rank is %d, expected 1' % (where, rows[0]['rank']))
    gaps = [(a['rank'], b['rank']) for a, b in zip(rows, rows[1:])
            if b['rank'] != a['rank'] + 1]
    if gaps:
        log.warn('%s: %d rank gap(s), first %d -> %d' % (
            where, len(gaps), gaps[0][0], gaps[0][1]))
    if entries is not None:
        check(len(rows) <= int(entries),
              '%s: %d rows but board reports %d entries' % (where, len(rows), entries))


def validate_outputs(workdir, cfg, log):
    ir_path = os.path.join(workdir, 'ir_data.json')
    pb_path = os.path.join(workdir, 'playerbase.json')
    check(os.path.exists(ir_path), 'ir_data.json was not produced')
    check(os.path.exists(pb_path), 'playerbase.json was not produced')
    min_bytes = int(cfg.get('validate.min_ir_data_bytes', 1000000))
    check(os.path.getsize(ir_path) >= min_bytes,
          'ir_data.json is only %d bytes (min %d)' % (os.path.getsize(ir_path), min_bytes))

    with open(ir_path, encoding='utf-8') as f:
        data = json.load(f)
    for key in ('overall', 'characters', 'combined', 'histogram', 'rip',
                'counts', 'personas'):
        check(key in data, 'ir_data.json: missing key %r' % key)

    overall = data['overall'] or {}
    check(overall.get('rows'), 'overall: no rows')
    check_rows(overall['rows'], 'overall', log, entries=overall.get('entries'))
    for r in overall['rows']:
        check(0 <= int(r['ir']) <= 10000, 'overall: IR %r out of range' % r['ir'])

    chars = data['characters'] or []
    check(len(chars) == 28, 'characters: expected 28, got %d' % len(chars))
    check(sorted(c['id'] for c in chars) == list(range(28)),
          'characters: ids are not exactly 0..27')
    check(len({c['name'] for c in chars}) == 28, 'characters: duplicate names')
    char_rows = 0
    for c in chars:
        check_rows(c['rows'], 'char %s' % c['name'], log, entries=c.get('entries'))
        for r in c['rows']:
            check(0 <= int(r['ir']) <= 10000, '%s: IR %r out of range' % (c['name'], r['ir']))
        char_rows += len(c['rows'])

    combined = data['combined'] or []
    check(len(combined) == char_rows,
          'combined: %d rows != %d character rows' % (len(combined), char_rows))
    prev = 0
    for r in combined:
        check(isinstance(r['rank'], int) and r['rank'] >= 1 and r['rank'] >= prev,
              'combined: rank %r breaks order' % r.get('rank'))
        prev = r['rank']
    check(combined[0]['rank'] == 1, 'combined: first rank is not 1')
    check(prev <= len(combined), 'combined: rank %d exceeds %d rows' % (prev, len(combined)))

    rip = data.get('rip') or {}
    for key in ('chars', 'player_tail', 'combined_tail', 'players'):
        check(key in rip, 'rip: missing %r' % key)
    counts = data.get('counts') or {}
    for key in ('playerbase', 'combos_pooled', 'combos_rip', 'combos_ir'):
        check(isinstance(counts.get(key), int) and counts[key] > 0,
              'counts: bad %r' % key)
    check(counts['playerbase'] == len(overall['rows']) + len(rip['player_tail']),
          'counts: playerbase %d != overall %d + rip tail %d' % (
              counts['playerbase'], len(overall['rows']), len(rip['player_tail'])))

    hist = data.get('histogram') or {}
    for key in ('lo', 'width', 'count', 'overall', 'all', 'chars'):
        check(key in hist, 'histogram: missing %r' % key)
    check(sum(hist['overall']) == len(overall['rows']), 'histogram: overall sum mismatch')
    check(sum(hist['all']) == len(combined), 'histogram: all sum mismatch')
    for c in chars:
        check(sum(hist['chars'][str(c['id'])]) == len(c['rows']),
              'histogram: char %s sum mismatch' % c['name'])

    personas = data.get('personas') or {}
    unnamed = sum(1 for r in overall['rows'] if not r.get('name'))
    max_unnamed = int(cfg.get('validate.max_missing_personas', 25))
    check(unnamed <= max_unnamed,
          'personas: %d overall rows without a persona (max %d) -- run the persona step'
          % (unnamed, max_unnamed))
    check(len(personas) >= len(overall['rows']) - max_unnamed,
          'personas: only %d persona records for %d overall rows'
          % (len(personas), len(overall['rows'])))

    with open(pb_path, encoding='utf-8') as f:
        pb = json.load(f)
    check(pb.get('total') == counts['playerbase'],
          'playerbase.json total %r != counts.playerbase %r' % (
              pb.get('total'), counts['playerbase']))
    check(isinstance(pb.get('generated_at'), int), 'playerbase.json: bad generated_at')
    hist_pb = pb.get('history') or []
    check(hist_pb and hist_pb[-1].get('total') == pb['total'],
          'playerbase.json: history tail does not match total')

    newest = 0
    for pat in cfg.get('validate.input_globs', DEFAULT_INPUT_GLOBS):
        for p in glob.glob(os.path.join(cfg.data_dir, pat)):
            if os.path.isfile(p):
                newest = max(newest, os.path.getmtime(p))
    max_age = float(cfg.get('validate.max_data_age_days', 30))
    if newest and time.time() - newest > max_age * 86400:
        log.warn('newest input dump is %.1f days old (max %.1f) -- is the crawl running?'
                 % ((time.time() - newest) / 86400.0, max_age))

    summary = {'at': utcnow(), 'total': counts['playerbase'],
               'overall_rows': len(overall['rows']),
               'characters': len(chars), 'char_rows': char_rows,
               'combined': len(combined),
               'rip_tail': len(rip['player_tail']),
               'unnamed_overall': unnamed}
    last = load_json(cfg.last_validate_path)
    if last and last.get('total'):
        drop = (last['total'] - summary['total']) * 100.0 / last['total']
        max_drop = float(cfg.get('validate.max_playerbase_drop_pct', 10))
        check(drop <= max_drop,
              'playerbase dropped %.1f%% since last validated run (%d -> %d, max %.1f%%)'
              % (drop, last['total'], summary['total'], max_drop))
    return summary


def compare_outputs(cfg, workdir, log):
    live = os.path.join(cfg.data_dir, 'ir_data.json')
    fresh = os.path.join(workdir, 'ir_data.json')
    if not os.path.exists(live):
        log.info('compare: no live ir_data.json yet')
        return
    if sha256_file(live) == sha256_file(fresh):
        log.info('compare: transform output is byte-identical to the live ir_data.json')
        return
    old = load_json(live) or {}
    new = load_json(fresh) or {}

    def brief(d):
        return 'overall=%d char_rows=%d playerbase=%s' % (
            len((d.get('overall') or {}).get('rows') or []),
            sum(len(c.get('rows') or []) for c in d.get('characters') or []),
            (d.get('counts') or {}).get('playerbase'))

    log.info('compare: output CHANGES (%s -> %s)' % (brief(old), brief(new)))


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--config', default=os.path.join(
        os.path.dirname(os.path.abspath(__file__)), 'config.json'))
    ap.add_argument('--dry-run', action='store_true',
                    help='build in a scratch dir and install nothing')
    ap.add_argument('--keep-workdir', action='store_true')
    args = ap.parse_args(argv)

    cfg = Config(args.config)
    log = Logger()
    workdir = None
    try:
        workdir = prepare_workdir(cfg, log)
        run_transform(cfg, workdir, log)
        summary = validate_outputs(workdir, cfg, log)
        compare_outputs(cfg, workdir, log)
        if not args.dry_run:
            for name in ('ir_data.json', 'playerbase.json'):
                src = os.path.join(workdir, name)
                dst = os.path.join(cfg.data_dir, name)
                tmp = dst + '.tmp.%d' % os.getpid()
                shutil.copy2(src, tmp)
                os.replace(tmp, dst)
            atomic_write_json(cfg.last_validate_path, summary)
            log.info('installed ir_data.json + playerbase.json into %s' % cfg.data_dir)
        log.info('validate OK: overall=%(overall_rows)d characters=%(characters)d '
                 'char_rows=%(char_rows)d combined=%(combined)d playerbase=%(total)d' % summary)
        return 0
    except (PipelineError, json.JSONDecodeError, KeyError, TypeError) as exc:
        log.error('FAIL: %s' % exc)
        return 1
    finally:
        if workdir:
            if args.keep_workdir:
                log.info('workdir kept: %s' % workdir)
            else:
                shutil.rmtree(workdir, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
