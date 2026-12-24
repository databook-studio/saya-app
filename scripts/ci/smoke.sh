#!/usr/bin/env bash
# Starts the debug app without its UI against the real engine, with git and without it, in a
# home of its own. It prints SAYA_SMOKE ok or failed.   smoke.sh <debug app binary>
set -euo pipefail
app=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Newer build layouts do not place the engine beside the app; place it, as a bundle does.
engine=$(dirname "$app")/saya-engine
if [ ! -x "$engine" ]; then
    echo 'the build did not place the engine beside the app; placing it'
    root=$(cd "$(dirname "$0")/../.." && pwd)
    host=$(rustc -vV | awk '/^host:/ { print $2 }')
    cp "$root/apps/desktop/src-tauri/binaries/saya-engine-$host" "$engine"
fi

# Everything on the usual PATH except git.
mkdir "$work/no-git"
for tool in /usr/bin/* /bin/*; do
    case $(basename "$tool") in git | git-*) ;; *) ln -sf "$tool" "$work/no-git/" 2>/dev/null || true ;; esac
done

check() {
    local label=$1 path=$2
    mkdir -p "$work/$label/home" "$work/$label/smoke work"
    env HOME="$work/$label/home" PATH="$path" SAYA_APP_SMOKE="$work/$label/smoke work" \
        "$app" >"$work/$label/out" 2>&1 &
    local pid=$!
    for _ in $(seq 90); do
        kill -0 "$pid" 2>/dev/null || break
        sleep 1
    done
    if kill -0 "$pid" 2>/dev/null; then
        kill "$pid"
        cat "$work/$label/out"
        echo "the app did not finish in 90 s ($label)" >&2
        return 1
    fi
    wait "$pid" || true
    echo "== $label"
    cat "$work/$label/out"
    grep -q 'SAYA_SMOKE ok' "$work/$label/out" || { echo "the start check failed ($label)" >&2; return 1; }
}

check with-git "$PATH"
if PATH="$work/no-git" command -v git >/dev/null; then echo 'git is still on PATH' >&2; exit 1; fi
check without-git "$work/no-git"
