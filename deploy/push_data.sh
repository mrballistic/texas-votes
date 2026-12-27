#!/usr/bin/env bash
# Upload the election data, which is built on this machine and not by GitHub.
# Usage: deploy/push_data.sh [--dry-run]. Settings come from deploy/.env (see .env.example).
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f deploy/.env ]; then set -a; . deploy/.env; set +a; fi
host=${DEPLOY_HOST:-mrballistic.com}
user=${DEPLOY_USER:-texasvotes-deploy}
from=data/publish
[ -f "$from/manifest.json" ] || { echo "error: $from/manifest.json is missing; run make data first" >&2; exit 1; }
count=$(find "$from" -type f | wc -l | tr -d ' ')
[ "$count" -ge 4000 ] || { echo "error: only $count files in $from; that looks incomplete" >&2; exit 1; }
ssh="ssh -o BatchMode=yes"
[ -z "${DEPLOY_KEY:-}" ] || ssh="$ssh -o IdentitiesOnly=yes -i $DEPLOY_KEY"
# The key is confined to the web folder, so the remote path starts there. The manifest goes
# last: it names the other files, so it must not arrive before them.
sync() { rsync -rltz --chmod=D755,F644 --exclude=.DS_Store -e "$ssh" "$@" "$from/" "$user@$host:data/"; }
sync --exclude=/manifest.json "$@"
sync --delete "$@"
echo "Sent $count files."
