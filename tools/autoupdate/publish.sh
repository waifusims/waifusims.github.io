#!/bin/bash
# Publish step: copy the generated datasets into the site repo, lint, build,
# commit only those data files and push the `live` branch (GitHub Pages
# deploys from it via .github/workflows/github-pages-build-deploy.yml).
#
# Every action is printed as a `+ command` line.  --dry-run prints the exact
# commands without touching the repo or running the build.
#
# Usage: publish.sh [--repo DIR] [--data DIR] [--branch live] [--remote origin]
#                   [--no-eslint] [--no-build] [--no-commit] [--no-push]
#                   [--allow-dirty] [--dry-run]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DATA_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG="$SCRIPT_DIR/config.json"
REPO=""
BRANCH="live"
REMOTE="origin"
SITE_DATA="src/data/uni2"
MSG_PREFIX="data(uni2): refresh"
DO_ESLINT=1
DO_BUILD=1
DO_COMMIT=1
DO_PUSH=1
DRY=0
ALLOW_DIRTY=0

while [ $# -gt 0 ]; do
  case "$1" in
    --repo) REPO="$2"; shift 2 ;;
    --data) DATA_DIR="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --remote) REMOTE="$2"; shift 2 ;;
    --site-data) SITE_DATA="$2"; shift 2 ;;
    --message-prefix) MSG_PREFIX="$2"; shift 2 ;;
    --no-eslint) DO_ESLINT=0; shift ;;
    --no-build) DO_BUILD=0; shift ;;
    --no-commit) DO_COMMIT=0; shift ;;
    --no-push) DO_PUSH=0; shift ;;
    --allow-dirty) ALLOW_DIRTY=1; shift ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "publish: unknown argument: $1" >&2; exit 2 ;;
  esac
done

log() { printf '%s [publish] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "FAIL: $*"; exit 1; }

# Defaults from config when run standalone.
if [ -z "$REPO" ] && [ -f "$CONFIG" ]; then
  REPO="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["paths"]["site_repo"])' "$CONFIG")"
fi
[ -n "$REPO" ] || die "--repo is required (or set paths.site_repo in config.json)"

run() {
  printf '+ %s\n' "$*"
  if [ "$DRY" = 0 ]; then "$@"; fi
}
run_in_repo() {
  printf '+ (cd %s && %s)\n' "$REPO" "$*"
  if [ "$DRY" = 0 ]; then ( cd "$REPO" && "$@" ); fi
}

[ -f "$DATA_DIR/ir_data.json" ] || die "missing $DATA_DIR/ir_data.json"
[ -f "$DATA_DIR/playerbase.json" ] || die "missing $DATA_DIR/playerbase.json"
[ -d "$REPO/.git" ] || die "$REPO is not a git repository"
[ -f "$REPO/$SITE_DATA/ir_data.json" ] || die "missing $REPO/$SITE_DATA/ir_data.json"
[ "$DRY" = 1 ] || [ -x "$REPO/node_modules/.bin/eslint" ] || die "eslint not installed in $REPO"
[ "$DRY" = 1 ] || [ -x "$REPO/node_modules/.bin/next" ] || die "next not installed in $REPO"

CURRENT_BRANCH="$(git -C "$REPO" branch --show-current)"
[ "$CURRENT_BRANCH" = "$BRANCH" ] || die "repo is on branch '$CURRENT_BRANCH', expected '$BRANCH'"

if [ "$ALLOW_DIRTY" = 0 ]; then
  OTHERS="$(git -C "$REPO" status --porcelain | grep -v " $SITE_DATA/" || true)"
  if [ -n "$OTHERS" ]; then
    printf '%s\n' "$OTHERS" | head -10
    die "worktree has changes outside $SITE_DATA (commit/stash them or pass --allow-dirty)"
  fi
fi

log "copying datasets into $REPO/$SITE_DATA"
run cp "$DATA_DIR/ir_data.json" "$REPO/$SITE_DATA/ir_data.json"
run cp "$DATA_DIR/playerbase.json" "$REPO/$SITE_DATA/playerbase.json"

if [ "$DO_ESLINT" = 1 ]; then
  log "eslint"
  run_in_repo ./node_modules/.bin/eslint .
fi
if [ "$DO_BUILD" = 1 ]; then
  log "next build"
  run_in_repo ./node_modules/.bin/next build
fi

COMMITTED=0
if [ "$DO_COMMIT" = 1 ]; then
  if [ -z "$(git -C "$REPO" status --porcelain -- "$SITE_DATA")" ]; then
    log "no changes under $SITE_DATA -- nothing to commit"
  else
    MSG="$MSG_PREFIX $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    run git -C "$REPO" add "$SITE_DATA/ir_data.json" "$SITE_DATA/playerbase.json"
    run git -C "$REPO" commit -m "$MSG" -- "$SITE_DATA/ir_data.json" "$SITE_DATA/playerbase.json"
    COMMITTED=1
  fi
fi

if [ "$DO_PUSH" = 1 ] && { [ "$COMMITTED" = 1 ] || [ "$DRY" = 1 ]; }; then
  log "push $REMOTE $BRANCH"
  run git -C "$REPO" push "$REMOTE" "$BRANCH"
fi

log "done (dry-run=$DRY)"
