#!/usr/bin/env python3
"""Materialize the transform inputs from every dump source of a board.

The crawler never appends to a shared legacy dump again: new rows go to
`refresh_dumps/<board>.txt`.  A board can therefore have several sources
(original harvest + refresh files), and the transform expects one section per
board in a fixed file.  This step rebuilds those files in a work directory:

  * parse every source with a tolerant header parser (handles both the legacy
    `board name=X entries=...` format and the current
    `board name=X handle=... entries=...` format);
  * normalize entry lines back to the legacy format (`ugc=` stripped, since
    the transform's regex predates that field);
  * key rows by rank, later sources win, and write ranks in ascending order.

Original dumps are never modified.
"""
import argparse
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import Config, Logger, Manifest  # noqa: E402

HEADER_RE = re.compile(
    r'^board name=(\S+) (?:handle=\d+ )?entries=(\d+) sort=(\d+) display=(\d+)')
ENTRY_RE = re.compile(r'^entry rank=(\d+) ')
HEX_RE = re.compile(r'^\s+hex=[0-9a-f]+')
UGC_RE = re.compile(r' ugc=\d+')


def iter_entry_blocks(path):
    """Yield {board, rank, entry, hex[]} for every entry line in a dump.

    Entries are attributed to the section header that precedes them, even
    when several sections for the same board are concatenated in one file.
    """
    board = None
    pending = None
    with open(path, 'r', encoding='utf-8', errors='replace') as f:
        for raw in f:
            line = raw.rstrip('\n')
            m = HEADER_RE.match(line)
            if m:
                if pending:
                    yield pending
                    pending = None
                board = m.group(1)
                continue
            m = ENTRY_RE.match(line)
            if m:
                if pending:
                    yield pending
                pending = {'board': board, 'rank': int(m.group(1)),
                           'entry': UGC_RE.sub('', line), 'hex': []}
                continue
            if pending is not None and HEX_RE.match(line):
                pending['hex'].append(line)
                continue
            if pending is not None:
                yield pending
                pending = None
    if pending is not None:
        yield pending


def collect_rows(cfg, name, board, log):
    """rank -> (entry line, hex lines); later sources win on duplicates.

    Ranks shift when players improve, so an incremental tail fetch can return
    a player already present at a lower rank.  Leaderboard entries are per
    player, so duplicates are dropped, keeping the better (lower) rank.
    Returns (rows, newest_source_mtime).
    """
    rows = {}
    newest = 0
    for rel in board.get('sources', []):
        path = os.path.join(cfg.data_dir, rel)
        if not os.path.exists(path):
            log.warn('merge: source missing for %s: %s' % (name, rel))
            continue
        newest = max(newest, os.path.getmtime(path))
        for blk in iter_entry_blocks(path):
            if blk['board'] != name:
                continue
            rows[blk['rank']] = (blk['entry'], blk['hex'])
    best = {}
    for rank in sorted(rows):
        entry, hexlines = rows[rank]
        m = re.search(r'steamid=(\d+)', entry)
        key = m.group(1) if m else 'rank:%d' % rank
        if key not in best:
            best[key] = (rank, entry, hexlines)
    dropped = len(rows) - len(best)
    if dropped:
        log.warn('merge: %s dropped %d duplicate steamid row(s) (rank shift)'
                 % (name, dropped))
    return ({rank: (entry, hexlines) for rank, entry, hexlines in best.values()},
            newest)


def materialize(cfg, manifest, workdir, log):
    """Write each configured family into workdir.  Returns a list of
    (output, boards, rows) for the families that produced data."""
    families = cfg.get('merge.families', []) or []
    os.makedirs(workdir, exist_ok=True)
    written = []
    for fam in families:
        out_name = fam['output']
        prefix = fam.get('prefix', 'board')
        names = ['%s%03d' % (prefix, n) for n in range(int(fam['from']), int(fam['to']) + 1)]
        lines, nboards, nrows, newest = [], 0, 0, 0
        for name in names:
            b = manifest.boards.get(name)
            if not b:
                continue
            rows, src_newest = collect_rows(cfg, name, b, log)
            newest = max(newest, src_newest)
            if not rows:
                continue
            entries = max(int(b.get('entries') or 0), max(rows))
            sort = b.get('sort') if b.get('sort') is not None else 2
            display = b.get('display') if b.get('display') is not None else 1
            lines.append('board name=%s entries=%d sort=%d display=%d'
                         % (name, entries, sort, display))
            for rank in sorted(rows):
                entry, hexlines = rows[rank]
                lines.append(entry)
                lines.extend(hexlines)
                nrows += 1
            nboards += 1
        if nboards:
            path = os.path.join(workdir, out_name)
            with open(path, 'w', encoding='utf-8') as f:
                f.write('\n'.join(lines) + '\n')
            if newest:
                # Keep the transform's generated_at stable between runs: it is
                # derived from input mtimes, and the merged file is rewritten
                # every run even when no new rows arrived.
                os.utime(path, (newest, newest))
            written.append((out_name, nboards, nrows))
            log.info('merge: %-28s <- %2d board(s), %6d row(s)'
                     % (out_name, nboards, nrows))
        else:
            log.warn('merge: no data for family %s' % out_name)
    return written


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--config', default=os.path.join(
        os.path.dirname(os.path.abspath(__file__)), 'config.json'))
    ap.add_argument('--workdir', required=True)
    args = ap.parse_args(argv)
    cfg = Config(args.config)
    log = Logger()
    manifest = Manifest(cfg)
    if not manifest.exists():
        raise SystemExit('manifest missing: run crawl.py --adopt first')
    for out, boards, rows in materialize(cfg, manifest, args.workdir, log):
        print('%s boards=%d rows=%d' % (out, boards, rows))
    return 0


if __name__ == '__main__':
    sys.exit(main())
