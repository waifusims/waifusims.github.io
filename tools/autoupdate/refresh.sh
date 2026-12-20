#!/bin/bash
# Entrypoint for one refresh run. All logic lives in refresh.py so the
# lockfile can be held for the whole pipeline (crawl -> validate -> publish).
#
#   ./refresh.sh --dry-run              plan only, no Steam calls
#   ./refresh.sh                        normal incremental run
#   ./refresh.sh --no-crawl             transform + validate only
#   ./refresh.sh --no-publish           skip the publish step
#   ./refresh.sh --adopt               rebuild the manifest from local dumps
#
# Scheduled via launchd/com.waifusims.uni2lb-refresh.plist (see AUTOUPDATE.md).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
exec python3 "$DIR/refresh.py" "$@"
