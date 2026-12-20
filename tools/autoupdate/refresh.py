#!/usr/bin/env python3
"""Orchestrator for one refresh run.

    lock -> crawl (incremental) -> validate (transform + checks) -> publish

Every run is logged to logs/refresh-<timestamp>.log (rotation keeps the
newest N).  A single-instance flock prevents overlapping scheduled runs.
`--dry-run` plans everything without Steam calls, writes or builds.

Exit status: 0 on success (including "another instance is running" and
"nothing to do"), nonzero on any failed step with a `FAIL:` line in the log.
"""
import argparse
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import (Config, FileLock, Logger, PipelineError,  # noqa: E402
                 atomic_write_json, rotate_logs, utcnow)

HERE = os.path.dirname(os.path.abspath(__file__))


def run_step(name, cmd, log):
    log.info('=== step %s: %s' % (name, ' '.join(cmd)))
    t0 = time.time()
    proc = subprocess.Popen(cmd, cwd=HERE, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, bufsize=1)
    for line in proc.stdout:
        log.raw(line.rstrip('\n'))
    rc = proc.wait()
    log.info('=== step %s: %s (%.1fs)' % (
        name, 'ok' if rc == 0 else 'FAILED rc=%d' % rc, time.time() - t0))
    return rc


def main(argv=None):
    ap = argparse.ArgumentParser(prog='refresh.sh', description=__doc__.splitlines()[0])
    ap.add_argument('--config', default=os.path.join(HERE, 'config.json'))
    ap.add_argument('--dry-run', action='store_true',
                    help='plan only: no Steam calls, no writes, no build')
    ap.add_argument('--no-crawl', action='store_true')
    ap.add_argument('--no-validate', action='store_true')
    ap.add_argument('--no-personas', action='store_true')
    ap.add_argument('--no-ugc', action='store_true')
    ap.add_argument('--no-publish', action='store_true')
    ap.add_argument('--publish', action='store_true',
                    help='publish even if config publish.enabled is false')
    ap.add_argument('--adopt', action='store_true',
                    help='rebuild the manifest from local dumps (no Steam)')
    args = ap.parse_args(argv)

    try:
        cfg = Config(args.config)
    except PipelineError as exc:
        sys.stderr.write('FAIL: %s\n' % exc)
        return 2

    log_path = None
    if not args.dry_run:
        os.makedirs(cfg.logs_dir, exist_ok=True)
        stamp = time.strftime('%Y%m%d-%H%M%S')
        log_path = os.path.join(cfg.logs_dir, 'refresh-%s.log' % stamp)
        if os.path.exists(log_path):
            log_path = os.path.join(cfg.logs_dir, 'refresh-%s-%d.log' % (stamp, os.getpid()))
    log = Logger(log_path)

    lock = FileLock(cfg.lock_path)
    if not args.dry_run:
        if not lock.acquire():
            log.info('SKIP: another refresh is already running (lock %s held by %s)'
                     % (cfg.lock_path, lock.holder()))
            log.close()
            return 0
        removed = rotate_logs(cfg.logs_dir, int(cfg.get('logs.keep', 20)))
        if removed:
            log.info('log rotation removed: %s' % ', '.join(removed))

    started = utcnow()
    steps = {}
    status = 'ok'
    try:
        log.info('refresh start (dry-run=%s) config=%s' % (args.dry_run, cfg.path))

        if args.no_crawl:
            steps['crawl'] = 'skipped'
            log.info('crawl: skipped (--no-crawl)')
        else:
            cmd = [sys.executable, os.path.join(HERE, 'crawl.py'), '--config', cfg.path]
            if args.dry_run:
                cmd.append('--dry-run')
            if args.adopt:
                cmd.append('--adopt')
            if args.no_personas:
                cmd.append('--no-personas')
            if args.no_ugc:
                cmd.append('--no-ugc')
            rc = run_step('crawl', cmd, log)
            steps['crawl'] = 'ok' if rc == 0 else 'failed'
            if rc:
                status = 'failed'
                raise PipelineError('crawl exited %d' % rc)

        if args.no_validate:
            steps['validate'] = 'skipped'
            log.info('validate: skipped (--no-validate)')
        else:
            cmd = [sys.executable, os.path.join(HERE, 'validate.py'), '--config', cfg.path]
            if args.dry_run:
                cmd.append('--dry-run')
            rc = run_step('validate', cmd, log)
            steps['validate'] = 'ok' if rc == 0 else 'failed'
            if rc:
                status = 'failed'
                raise PipelineError('validate exited %d' % rc)

        publish_enabled = bool(cfg.get('publish.enabled', False))
        if args.publish:
            publish_enabled = True
        if args.no_publish:
            publish_enabled = False
        if not publish_enabled:
            steps['publish'] = 'skipped'
            log.info('publish: disabled (config publish.enabled=false or --no-publish)')
        else:
            site_data = os.path.relpath(cfg.site_data_dir, cfg.site_repo)
            cmd = ['bash', os.path.join(HERE, 'publish.sh'),
                   '--data', cfg.data_dir, '--repo', cfg.site_repo,
                   '--branch', cfg.get('publish.branch', 'live'),
                   '--remote', cfg.get('publish.remote', 'origin'),
                   '--site-data', site_data,
                   '--message-prefix', cfg.get('publish.commit_prefix', 'data(uni2): refresh')]
            if not cfg.get('publish.run_eslint', True):
                cmd.append('--no-eslint')
            if not cfg.get('publish.run_build', True):
                cmd.append('--no-build')
            if not cfg.get('publish.commit', True):
                cmd.append('--no-commit')
            if not cfg.get('publish.push', True):
                cmd.append('--no-push')
            if not cfg.get('publish.require_clean_worktree', True):
                cmd.append('--allow-dirty')
            if args.dry_run:
                cmd.append('--dry-run')
            rc = run_step('publish', cmd, log)
            steps['publish'] = 'ok' if rc == 0 else 'failed'
            if rc:
                status = 'failed'
                raise PipelineError('publish exited %d' % rc)
    except PipelineError as exc:
        status = 'failed'
        log.error('FAIL: %s' % exc)
    finally:
        if not args.dry_run:
            atomic_write_json(cfg.last_run_path, {
                'started_at': started, 'finished_at': utcnow(),
                'status': status, 'dry_run': args.dry_run,
                'steps': steps, 'log': log_path,
            })
        log.info('refresh %s%s' % (status.upper(),
                                  '' if args.dry_run else ' (log: %s)' % log_path))
        lock.release()
        log.close()
    return 0 if status == 'ok' else 1


if __name__ == '__main__':
    sys.exit(main())
