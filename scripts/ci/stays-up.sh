#!/usr/bin/env bash
# Starts a packaged app in a home of its own and checks that it is still running 20 s later.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
HOME="$work" "$1" >"$work/out" 2>&1 &
pid=$!
sleep 20
if ! kill -0 "$pid" 2>/dev/null; then
    cat "$work/out"
    echo 'the app closed by itself' >&2
    exit 1
fi
kill "$pid"
wait "$pid" 2>/dev/null || true
