#!/usr/bin/env python3
"""Human gate for new board families.

The scheduled pipeline only crawls boards already listed in config.json
`approved_boards`.  This tool is the deliberate, manual way to discover and
approve new ones:

    approve_boards.py list
    approve_boards.py probe 558 600        # read-only sweep, NO rows fetched
    approve_boards.py approve 558 560 --yes
    approve_boards.py deny 558 600

`probe` contacts Steam (one `uni2lb sweep`, existence/entry counts only) and
records the result as a proposal.  `approve` edits config.json; nothing is
fetched by this script.
"""
import argparse
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import (Config, Logger, Manifest, PipelineError,  # noqa: E402
                 utcnow)


def cmd_list(cfg, manifest, log, args):
    log.raw('approved board families:')
    for e in cfg.raw.get('approved_boards', []):
        if 'name' in e:
            log.raw('  %-14s refresh=%s' % (e['name'], e.get('refresh', True)))
        else:
            log.raw('  %s%03d..%s%03d  refresh=%s' % (
                e.get('prefix', 'board'), e['from'],
                e.get('prefix', 'board'), e['to'], e.get('refresh', True)))
    log.raw('')
    if manifest.proposals:
        log.raw('proposals (NOT crawled until approved):')
        for name, info in sorted(manifest.proposals.items()):
            log.raw('  %-12s entries=%-6s seen=%s' % (
                name, info.get('entries', '?'), info.get('seen_at', '?')))
    else:
        log.raw('proposals: none (run `probe <from> <to>` to look for new boards)')
    return 0


def cmd_probe(cfg, manifest, log, args):
    prefix = args.prefix
    out_path = os.path.join(cfg.state_dir,
                           'probe_%s_%03d_%03d.txt' % (prefix, args.from_, args.to))
    os.makedirs(cfg.state_dir, exist_ok=True)
    cmd = [cfg.uni2lb, 'sweep', str(args.from_), str(args.to)]
    log.info('probing %s%03d..%03d with `%s` (read-only, no rows)'
             % (prefix, args.from_, args.to, ' '.join(cmd)))
    cp = subprocess.run(cmd, cwd=cfg.data_dir, capture_output=True, text=True,
                        timeout=args.timeout)
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write(cp.stdout)
        if cp.stderr:
            f.write(cp.stderr)
    log.info('probe output saved to %s' % out_path)
    if cp.returncode != 0:
        raise PipelineError('sweep exited %d (is the Steam client logged in?)' % cp.returncode)
    found = 0
    for line in cp.stdout.splitlines():
        m = re.match(r'^(%s\d+) found .*entries=(\d+)' % re.escape(prefix), line)
        if m and int(m.group(2)) > 0:
            manifest.proposals[m.group(1)] = {'entries': int(m.group(2)),
                                              'seen_at': utcnow()}
            found += 1
            log.raw('  proposal: %-12s entries=%s' % (m.group(1), m.group(2)))
    manifest.save()
    log.info('%d board(s) recorded as proposals; nothing was crawled' % found)
    return 0


def cmd_approve(cfg, manifest, log, args):
    if not args.yes:
        raise PipelineError('refusing to edit config without --yes (review `list` first)')
    prefix = args.prefix
    already = all(cfg.allowlist.is_approved('%s%03d' % (prefix, n))
                  for n in range(args.from_, args.to + 1))
    if already:
        log.info('range %s%03d..%03d is already approved' % (prefix, args.from_, args.to))
    else:
        cfg.raw.setdefault('approved_boards', []).append(
            {'prefix': prefix, 'from': args.from_, 'to': args.to, 'refresh': True})
        cfg.save()
        log.info('approved %s%03d..%03d in %s (refresh=true)'
                 % (prefix, args.from_, args.to, cfg.path))
    removed = 0
    for n in range(args.from_, args.to + 1):
        if manifest.proposals.pop('%s%03d' % (prefix, n), None) is not None:
            removed += 1
    if removed:
        manifest.save()
        log.info('cleared %d proposal(s)' % removed)
    return 0


def cmd_deny(cfg, manifest, log, args):
    prefix = args.prefix
    removed = 0
    for n in range(args.from_, args.to + 1):
        if manifest.proposals.pop('%s%03d' % (prefix, n), None) is not None:
            removed += 1
    if removed:
        manifest.save()
    log.info('denied/cleared %d proposal(s); config unchanged' % removed)
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--config', default=os.path.join(
        os.path.dirname(os.path.abspath(__file__)), 'config.json'))
    sub = ap.add_subparsers(dest='cmd', required=True)

    sub.add_parser('list')

    p = sub.add_parser('probe', help='read-only sweep for board existence/counts')
    p.add_argument('from_', type=int)
    p.add_argument('to', type=int)
    p.add_argument('--prefix', default='board')
    p.add_argument('--timeout', type=float, default=900)

    for name in ('approve', 'deny'):
        p = sub.add_parser(name)
        p.add_argument('from_', type=int)
        p.add_argument('to', type=int)
        p.add_argument('--prefix', default='board')
        if name == 'approve':
            p.add_argument('--yes', action='store_true')

    args = ap.parse_args(argv)
    cfg = Config(args.config)
    manifest = Manifest(cfg)
    log = Logger()
    try:
        return {'list': cmd_list, 'probe': cmd_probe,
                'approve': cmd_approve, 'deny': cmd_deny}[args.cmd](
                    cfg, manifest, log, args)
    except PipelineError as exc:
        log.error('FAIL: %s' % exc)
        return 1


if __name__ == '__main__':
    sys.exit(main())
