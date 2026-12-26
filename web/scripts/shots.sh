#!/bin/sh
# Run several screenshots at once. Each argument is one set of shot.mjs arguments.
cd "$(dirname "$0")/.." || exit 1
for args in "$@"; do
  eval "node scripts/shot.mjs $args" 2>&1 | head -c 1500 &
done
wait
