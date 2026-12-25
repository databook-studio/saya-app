#!/usr/bin/env bash
# Proves an update end to end on a Mac: builds 0.1.0 and 0.1.1 with a key made here and thrown
# away, serves the feed on this computer only, and lets the older app update itself. Then it
# tries a tampered package, an older version and an old package under a new number.
# Debug builds with their own config: a release build has none of this.
# 0.1.0's saved files are put there first and checked after the update; with SAYA_PROOF_OLD_ENGINE
# set to the engine 0.1.0 shipped, so are two chats that engine made.
#   update-proof.sh <work folder, emptied first>
set -euo pipefail
work=${1:?usage: update-proof.sh <work folder>}
root=$(cd "$(dirname "$0")/../.." && pwd)
port=${SAYA_PROOF_PORT:-5192}
rm -rf "$work"
mkdir -p "$work/serve" "$work/installed" "$work/home"
work=$(cd "$work" && pwd)
cd "$root"

npm run tauri -w apps/desktop -- signer generate --ci -p proof -w "$work/key" >/dev/null

build() { # <version> -> $work/<version>/SAYA.app, its engine signed as a release signs it
    cat >"$work/$1.json" <<JSON
{ "version": "$1", "plugins": { "updater": {
    "pubkey": "$(cat "$work/key.pub")",
    "endpoints": ["http://127.0.0.1:$port/latest.json"],
    "dangerousInsecureTransportProtocol": true } } }
JSON
    APPLE_SIGNING_IDENTITY=- npm run tauri -w apps/desktop -- build --debug --bundles app \
        --config "$work/$1.json" >"$work/build-$1.log" 2>&1
    mkdir "$work/$1"
    ditto apps/desktop/src-tauri/target/debug/bundle/macos/SAYA.app "$work/$1/SAYA.app"
    node scripts/macos-engine-identifier.mjs "$work/$1/SAYA.app" - >/dev/null
}
build 0.1.0
build 0.1.1

package="SAYA_0.1.1.app.tar.gz"
COPYFILE_DISABLE=1 tar -czf "$work/serve/$package" -C "$work/0.1.1" SAYA.app
TAURI_SIGNING_PRIVATE_KEY_PATH="$work/key" TAURI_SIGNING_PRIVATE_KEY_PASSWORD=proof \
    npm run tauri -w apps/desktop -- signer sign --app-version 0.1.1 "$work/serve/$package" >/dev/null
cp "$work/serve/$package" "$work/good"

feed() { # <announced version>
    local entry
    entry="{ \"signature\": \"$(cat "$work/serve/$package.sig")\", \"url\": \"http://127.0.0.1:$port/$package\" }"
    cat >"$work/serve/latest.json" <<JSON
{ "version": "$1", "notes": "https://saya.databookstudio.com/releases/v$1/",
  "platforms": { "darwin-aarch64": $entry, "darwin-x86_64": $entry } }
JSON
}

python3 -m http.server "$port" --bind 127.0.0.1 --directory "$work/serve" >"$work/server.log" 2>&1 &
server=$!
trap 'kill $server 2>/dev/null || true' EXIT
sleep 1

app="$work/installed/SAYA.app"
data="$work/home/Library/Application Support/com.databookstudio.saya"
install_old() {
    rm -rf "$app"
    ditto "$work/0.1.0/SAYA.app" "$app"
}
version() { /usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist"; }
run() { # <log> <line that ends the run>
    env -i HOME="$work/home" PATH=/usr/bin:/bin SAYA_UPDATE_SMOKE=1 \
        "$app/Contents/MacOS/saya-desktop" >"$work/$1" 2>&1 &
    for _ in $(seq 90); do
        grep -q "$2" "$work/$1" && break
        sleep 1
    done
    sleep 3
    grep 'SAYA_UPDATE' "$work/$1" || true
    grep -q "$2" "$work/$1" || { cat "$work/$1"; echo "expected: $2" >&2; exit 1; }
}
expect_version() {
    [ "$(version)" = "$1" ] || { echo "the app is $(version), expected $1" >&2; exit 1; }
}

old_data="$root/scripts/release/old-data.py"
python3 "$old_data" seed "$work/home" "$data" ${SAYA_PROOF_OLD_ENGINE:+"$SAYA_PROOF_OLD_ENGINE"}

echo '== 0.1.0 updates itself to 0.1.1 and relaunches'
install_old
feed 0.1.1
run update.log 'SAYA_UPDATE none: running 0.1.1'
expect_version 0.1.1
codesign --verify --strict --deep "$app"
engine=$(codesign -dv "$app/Contents/MacOS/saya-engine" 2>&1)
grep -q '^Identifier=saya$' <<<"$engine"
echo "   version $(version), signature valid, engine identifier saya"
python3 "$old_data" check "$work/home" "$data" "$app/Contents/MacOS/saya-engine"

echo '== a tampered package changes nothing'
install_old
printf 'x' | dd of="$work/serve/$package" bs=1 seek=1000 conv=notrunc 2>/dev/null
run tampered.log 'SAYA_UPDATE failed: the update could not be downloaded and verified'
expect_version 0.1.0
cp "$work/good" "$work/serve/$package"

echo '== an old package announced under a new number is refused'
feed 0.1.2
run relabelled.log 'SAYA_UPDATE failed: the update could not be downloaded and verified'
expect_version 0.1.0

echo '== an older version is not offered'
feed 0.0.9
run older.log 'SAYA_UPDATE none: running 0.1.0'
expect_version 0.1.0

pkill -f "$app/Contents/MacOS/" 2>/dev/null || true
echo 'the update proof passed'
