#!/usr/bin/env bash
# Every web check, with independent ones side by side. The browser tests build and serve a copy, so a dev or
# preview server in web/ can keep running. Usage: scripts/check.sh [playwright arguments]
set -uo pipefail
web="$(cd "$(dirname "$0")/.." && pwd)"
copy=/tmp/txv/e2e
mkdir -p "$copy/web"
rsync -a --delete --exclude node_modules --exclude dist --exclude dist-e2e --exclude test-results "$web" "$web/../deploy" "$copy/"
ln -sfn "$web/node_modules" "$copy/web/node_modules"
ln -sfn "$web/../fixtures" "$copy/fixtures"
cd "$web" || exit 1
npx vue-tsc --noEmit >/tmp/txv/types.log 2>&1 & types=$!
npx eslint . --max-warnings 0 >/tmp/txv/lint.log 2>&1 & lint=$!
npx vitest run >/tmp/txv/unit.log 2>&1 & unit=$!
(cd "$copy/web" && npx playwright test "$@") >/tmp/txv/e2e.log 2>&1 & e2e=$!
bad=0
for job in types lint unit e2e; do
  if wait "${!job}"; then echo "$job passed"; else echo "$job FAILED (/tmp/txv/$job.log)"; bad=1; fi
done
exit $bad
