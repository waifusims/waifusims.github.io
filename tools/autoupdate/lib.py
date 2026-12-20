#!/usr/bin/env python3
"""Shared helpers for the UNI2 leaderboard auto-update pipeline.

Standard library only (Python 3.8+; this machine runs the system 3.9).

Design invariants this module helps enforce:
  * every Steam read is persisted to a dump before its coverage is recorded;
  * a dump file is never re-fetched -- the manifest records covered ranks;
  * a crash mid-append can never duplicate rows: the manifest stores the
    committed byte length of every dump and the next run truncates anything
    after it before fetching again;
  * nothing here ever calls a mutating Steamworks API.  The only network
    traffic is produced by uni2lb (read-only leaderboard queries) and
    fetch_personas.py (GetPlayerSummaries).
"""
import errno
import fcntl
import glob
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone

SCHEMA_VERSION = 1

BOARD_HEADER_RE = re.compile(
    r'^board name=(\S+) (?:handle=\d+ )?entries=(\d+) sort=(\d+) display=(\d+)')
BOARD_FIND_RE = re.compile(
    r'^(\S+) found handle=\d+ entries=(\d+) sort=(\d+) display=(\d+)')
ENTRY_RE = re.compile(r'^entry rank=(\d+) score=(-?\d+) steamid=(\d+)')
STEAMID_RE = re.compile(r'steamid=(\d+)')


class PipelineError(RuntimeError):
    """A failure that should abort the run with a clear message."""


# --------------------------------------------------------------------------
# small utilities
# --------------------------------------------------------------------------
def utcnow():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def board_name(num):
    return 'board%03d' % int(num)


def merge_ranges(ranges):
    """[[1,5],[6,9],[12,12]] -> [[1,9],[12,12]] (sorted, inclusive)."""
    out = []
    for a, b in sorted((int(a), int(b)) for a, b in ranges if int(b) >= int(a)):
        if out and a <= out[-1][1] + 1:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def ranges_total(ranges):
    return sum(b - a + 1 for a, b in merge_ranges(ranges))


def ranges_max(ranges):
    merged = merge_ranges(ranges)
    return merged[-1][1] if merged else 0


def missing_ranges(ranges, entries):
    """Gaps inside 1..entries not covered by ranges."""
    gaps, cur = [], 1
    for a, b in merge_ranges(ranges):
        if b < cur:
            continue
        if a > cur:
            gaps.append([cur, min(a - 1, entries)])
        cur = max(cur, b + 1)
        if cur > entries:
            break
    if cur <= entries:
        gaps.append([cur, entries])
    return [g for g in gaps if g[1] >= g[0]]


def sha256_file(path, limit=None):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        left = limit
        while True:
            n = 1 << 20 if left is None else min(1 << 20, left)
            if n <= 0:
                break
            buf = f.read(n)
            if not buf:
                break
            h.update(buf)
            if left is not None:
                left -= len(buf)
    return h.hexdigest()


def atomic_write_json(path, obj, indent=1):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp = path + '.tmp.%d' % os.getpid()
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=indent)
        f.write('\n')
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def load_json(path, default=None):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def read_text(path):
    with open(path, 'r', encoding='utf-8', errors='replace') as f:
        return f.read()


def rotate_logs(logs_dir, keep, pattern='refresh-*.log'):
    """Delete the oldest logs beyond `keep`.  Local only, never touches a
    running log (the current process holds its own file open)."""
    files = sorted(glob.glob(os.path.join(logs_dir, pattern)),
                   key=lambda p: os.path.getmtime(p), reverse=True)
    removed = []
    for path in files[keep:]:
        try:
            os.remove(path)
            removed.append(os.path.basename(path))
        except OSError:
            pass
    return removed


# --------------------------------------------------------------------------
# logging
# --------------------------------------------------------------------------
class Logger:
    """Timestamped lines to stdout and (optionally) a log file.

    raw() is for plan/table/child output: no timestamp so the log stays a
    faithful transcript of what the child processes printed.
    """

    def __init__(self, log_path=None, echo=True):
        self.log_path = log_path
        self.echo = echo
        self._fh = None
        if log_path:
            os.makedirs(os.path.dirname(os.path.abspath(log_path)), exist_ok=True)
            self._fh = open(log_path, 'a', encoding='utf-8')

    def _emit(self, line):
        if self.echo:
            sys.stdout.write(line + '\n')
            sys.stdout.flush()
        if self._fh:
            self._fh.write(line + '\n')
            self._fh.flush()

    def raw(self, line=''):
        self._emit(line)

    def info(self, msg):
        self._emit('%s [info] %s' % (utcnow(), msg))

    def warn(self, msg):
        self._emit('%s [warn] %s' % (utcnow(), msg))

    def error(self, msg):
        self._emit('%s [ERROR] %s' % (utcnow(), msg))

    def close(self):
        if self._fh:
            self._fh.close()
            self._fh = None


# --------------------------------------------------------------------------
# single-instance lock
# --------------------------------------------------------------------------
class FileLock:
    """flock()-based single-instance lock.  The kernel releases it when the
    process dies, so a crash never leaves a stale lock that blocks runs."""

    def __init__(self, path):
        self.path = path
        self._fd = None

    def acquire(self):
        os.makedirs(os.path.dirname(os.path.abspath(self.path)), exist_ok=True)
        fd = os.open(self.path, os.O_RDWR | os.O_CREAT, 0o644)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as e:
            os.close(fd)
            if e.errno in (errno.EAGAIN, errno.EACCES):
                return False
            raise
        os.ftruncate(fd, 0)
        os.write(fd, ('%d %s\n' % (os.getpid(), utcnow())).encode())
        self._fd = fd
        return True

    def holder(self):
        try:
            return read_text(self.path).strip()
        except OSError:
            return '?'

    def release(self):
        if self._fd is not None:
            try:
                fcntl.flock(self._fd, fcntl.LOCK_UN)
            finally:
                os.close(self._fd)
                self._fd = None


# --------------------------------------------------------------------------
# config + board allowlist
# --------------------------------------------------------------------------
class Allowlist:
    """Expanded from config `approved_boards`.

    Entries are either {"prefix": "board", "from": N, "to": M,
    "refresh": bool} or {"name": "data_slot_01", "refresh": bool}.
    Anything not listed here is NEVER crawled -- a new board family only
    enters through an explicit human approval (see approve_boards.py).
    """

    def __init__(self, entries):
        self.entries = entries or []
        self._refresh = {}          # name -> bool, insertion ordered

        def add(name, refresh):
            # first entry wins for duplicates
            self._refresh.setdefault(name, bool(refresh))

        for e in self.entries:
            if 'name' in e:
                add(e['name'], e.get('refresh', True))
            else:
                prefix = e.get('prefix', 'board')
                for n in range(int(e['from']), int(e['to']) + 1):
                    add('%s%03d' % (prefix, n), e.get('refresh', True))

    def names(self, refreshable_only=False):
        return [n for n, r in self._refresh.items()
                if r or not refreshable_only]

    def is_approved(self, name):
        return name in self._refresh

    def is_refreshable(self, name):
        return self._refresh.get(name, False)

    def describe(self):
        parts = []
        for e in self.entries:
            if 'name' in e:
                parts.append('%s%s' % (e['name'], '' if e.get('refresh', True) else ' (frozen)'))
            else:
                parts.append('%s%03d..%s%03d%s' % (
                    e.get('prefix', 'board'), e['from'],
                    e.get('prefix', 'board'), e['to'],
                    '' if e.get('refresh', True) else ' (frozen)'))
        return ', '.join(parts) if parts else '(none)'


class Config:
    def __init__(self, path):
        self.path = os.path.abspath(path)
        self.base = os.path.dirname(self.path)
        self.raw = load_json(self.path)
        if self.raw is None:
            raise PipelineError('config not found: %s' % self.path)
        p = self.raw.get('paths', {})
        self.data_dir = self._resolve(p.get('data_dir', '..'))
        self.uni2lb = self._resolve(p.get('uni2lb', '../uni2lb'))
        self.transform_script = self._resolve(p.get('transform_script', '../build_ir_json.py'))
        self.personas_script = self._resolve(p.get('personas_script', '../fetch_personas.py'))
        self.site_repo = self._resolve(p.get('site_repo', '.'))
        self.site_data_dir = os.path.join(self.site_repo, p.get('site_data_dir', 'src/data/uni2/'))
        self.state_dir = self._resolve(p.get('state_dir', 'state'))
        self.logs_dir = self._resolve(p.get('logs_dir', 'logs'))

        self.manifest_path = os.path.join(self.state_dir, 'manifest.json')
        self.journal_path = os.path.join(self.state_dir, 'manifest.journal.jsonl')
        self.lock_path = os.path.join(self.state_dir, 'refresh.lock')
        self.last_run_path = os.path.join(self.state_dir, 'last_run.json')
        self.last_validate_path = os.path.join(self.state_dir, 'last_validate.json')

        self.allowlist = Allowlist(self.raw.get('approved_boards', []))
        self.adopt_dumps = self.raw.get('adopt', {}).get('dumps', [])

    def _resolve(self, value):
        if os.path.isabs(value):
            return value
        return os.path.abspath(os.path.join(self.base, value))

    def get(self, dotted, default=None):
        cur = self.raw
        for key in dotted.split('.'):
            if not isinstance(cur, dict) or key not in cur:
                return default
            cur = cur[key]
        return cur

    def save(self):
        atomic_write_json(self.path, self.raw, indent=2)


# --------------------------------------------------------------------------
# dump parsing
# --------------------------------------------------------------------------
def parse_dump(path):
    """Parse any uni2lb text dump (range, tops, users, sweep/find fragments).

    Returns {board_name: {entries, sort, display, ranks(set), downloaded}}.
    Unknown/noise lines (the SDK banner, session line, errors) are ignored.
    """
    boards = {}
    cur = None
    for line in open(path, 'r', encoding='utf-8', errors='replace'):
        m = BOARD_HEADER_RE.match(line)
        if m:
            name, entries, sort, display = m.group(1), int(m.group(2)), int(m.group(3)), int(m.group(4))
            cur = boards.setdefault(name, {'entries': 0, 'sort': None,
                                           'display': None, 'ranks': set(),
                                           'downloaded': 0})
            cur['entries'] = max(cur['entries'], entries)
            cur['sort'] = sort
            cur['display'] = display
            continue
        m = ENTRY_RE.match(line)
        if m and cur is not None:
            cur['ranks'].add(int(m.group(1)))
            continue
        m = re.match(r'^downloaded=(\d+)', line)
        if m and cur is not None:
            cur['downloaded'] += int(m.group(1))
    return boards


# --------------------------------------------------------------------------
# manifest
# --------------------------------------------------------------------------
class Manifest:
    """Incremental record of everything already dumped.

    File layout (see manifest.schema.json):
      boards.<name>  {entries, ranges, dump, sort, display, last_fetch_at...}
      files.<dump>   {committed_bytes, sha256, boards[]}
      personas       {last_run, covered_ids}
      ugc.<sid:board>{status, handle, file, bytes, fetched_at}
      proposals      {boardNNN: {entries, seen_at}}   -- never auto-crawled
    """

    def __init__(self, cfg):
        self.cfg = cfg
        self.path = cfg.manifest_path
        self.journal_path = cfg.journal_path
        self.data = self._empty()
        loaded = load_json(self.path)
        if loaded is not None:
            if loaded.get('version') != SCHEMA_VERSION:
                raise PipelineError('manifest %s has version %r, expected %d' % (
                    self.path, loaded.get('version'), SCHEMA_VERSION))
            for key in self.data:
                if key in loaded:
                    self.data[key] = loaded[key]

    @staticmethod
    def _empty():
        return {'version': SCHEMA_VERSION, 'updated_at': None, 'boards': {},
                'files': {}, 'personas': {}, 'ugc': {}, 'proposals': {}}

    def exists(self):
        return os.path.exists(self.path)

    @property
    def boards(self):
        return self.data['boards']

    @property
    def files(self):
        return self.data['files']

    @property
    def ugc(self):
        return self.data['ugc']

    @property
    def proposals(self):
        return self.data['proposals']

    def save(self):
        self.data['updated_at'] = utcnow()
        atomic_write_json(self.path, self.data)

    def journal(self, **event):
        event.setdefault('at', utcnow())
        os.makedirs(os.path.dirname(self.journal_path), exist_ok=True)
        with open(self.journal_path, 'a', encoding='utf-8') as f:
            f.write(json.dumps(event, sort_keys=True) + '\n')

    # -- adoption from existing dumps (local only, never Steam) -----------
    def adopt_dumps(self, logger):
        """Rebuild board coverage from the dumps listed in config `adopt.dumps`.

        A board may live in several dumps (an original harvest plus later
        refresh files); all of them are kept as sources, in config order, so
        later files win when the same rank appears twice.
        """
        boards = {}
        for pattern in self.cfg.adopt_dumps:
            for rel in sorted(glob.glob(os.path.join(self.cfg.data_dir, pattern))):
                rel_name = os.path.relpath(rel, self.cfg.data_dir)
                if not os.path.isfile(rel):
                    continue
                parsed = parse_dump(rel)
                for name, info in parsed.items():
                    if not self.cfg.allowlist.is_approved(name):
                        continue
                    ranks = info['ranks']
                    if not ranks:
                        continue
                    b = boards.setdefault(name, {
                        'entries': 0, 'ranges': [], 'sources': [],
                        'sort': info['sort'], 'display': info['display'],
                        'adopted': True,
                        'last_fetch_at': datetime.fromtimestamp(
                            os.path.getmtime(rel), timezone.utc).isoformat(timespec='seconds'),
                    })
                    if rel_name not in b['sources']:
                        b['sources'].append(rel_name)
                    b['ranges'] = merge_ranges(
                        b['ranges'] + [[r, r] for r in ranks])
                    b['entries'] = max(b['entries'], info['entries'],
                                       ranges_max(b['ranges']))
        self.data['boards'] = boards

        # Rebuild the file table from the dumps that are actually referenced.
        self.data['files'] = {}
        for name, b in self.boards.items():
            for rel in b['sources']:
                self.data['files'].setdefault(rel, {'boards': []})['boards'].append(name)
        for rel, meta in self.data['files'].items():
            path = os.path.join(self.cfg.data_dir, rel)
            if not os.path.exists(path):
                raise PipelineError('manifest references missing dump %s' % rel)
            meta['boards'] = sorted(set(meta['boards']))
            meta['committed_bytes'] = os.path.getsize(path)
            meta['sha256'] = sha256_file(path)
        logger.info('adopt: %d board records from %d dump file(s)' % (
            len(boards), len(self.data['files'])))
        return len(boards)

    # -- integrity --------------------------------------------------------
    def verify_files(self, repair_trailing=True, logger=None):
        """Check every tracked dump against its committed length/hash.

        Trailing bytes after the committed length are the remains of an
        interrupted append; they are truncated so a retry cannot duplicate
        rows.  A truncated or externally edited dump is a hard error.
        """
        for rel, meta in self.data['files'].items():
            path = os.path.join(self.cfg.data_dir, rel)
            if not os.path.exists(path):
                raise PipelineError('tracked dump disappeared: %s' % rel)
            size = os.path.getsize(path)
            committed = int(meta.get('committed_bytes', 0))
            if size < committed:
                raise PipelineError(
                    '%s is %d bytes but the manifest committed %d -- dump was truncated '
                    'outside the pipeline; restore it or re-run with --adopt after review'
                    % (rel, size, committed))
            if size > committed:
                if not repair_trailing:
                    raise PipelineError(
                        '%s has %d uncommitted trailing bytes (interrupted run); '
                        'a real run would truncate them' % (rel, size - committed))
                with open(path, 'r+b') as f:
                    f.truncate(committed)
                    f.flush()
                    os.fsync(f.fileno())
                if logger:
                    logger.warn('truncated %d uncommitted bytes from %s (interrupted append)'
                                % (size - committed, rel))
            if committed and meta.get('sha256'):
                actual = sha256_file(path, limit=committed)
                if actual != meta['sha256']:
                    raise PipelineError(
                        '%s sha256 mismatch -- the dump changed outside the pipeline; '
                        'refusing to touch it' % rel)

    # -- append a verified chunk -----------------------------------------
    def append_chunk(self, board, dump_rel, content, ranks, entries, sort, display):
        path = os.path.join(self.cfg.data_dir, dump_rel)
        if os.path.dirname(path):
            os.makedirs(os.path.dirname(path), exist_ok=True)
        need_nl = False
        if os.path.exists(path) and os.path.getsize(path):
            with open(path, 'rb') as f:
                f.seek(-1, os.SEEK_END)
                need_nl = f.read(1) != b'\n'
        if isinstance(content, str):
            content = content.encode()
        if not content.endswith(b'\n'):
            content += b'\n'
        with open(path, 'ab') as f:
            if need_nl:
                f.write(b'\n')
            f.write(content)
            f.flush()
            os.fsync(f.fileno())

        meta = self.data['files'].setdefault(dump_rel, {'boards': []})
        meta['committed_bytes'] = os.path.getsize(path)
        meta['sha256'] = sha256_file(path)
        if board not in meta['boards']:
            meta['boards'].append(board)
            meta['boards'].sort()

        b = self.boards.setdefault(board, {'ranges': [], 'sources': []})
        if dump_rel not in b.setdefault('sources', []):
            b['sources'].append(dump_rel)
        b['ranges'] = merge_ranges(list(b.get('ranges', [])) + [[r, r] for r in ranks])
        b['entries'] = int(entries)
        b['sort'] = sort
        b['display'] = display
        b['adopted'] = False
        b['last_fetch_at'] = utcnow()
        self.journal(action='append', board=board, dump=dump_rel,
                     ranks=[min(ranks), max(ranks)], rows=len(ranks), entries=entries)
