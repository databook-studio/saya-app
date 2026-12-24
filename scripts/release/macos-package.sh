#!/usr/bin/env bash
# Turns a built SAYA.app into what a release ships: re-signs the engine, notarises and staples
# the app, makes the update package and the disk image, then checks both as Gatekeeper does.
#   macos-package.sh <SAYA.app> <version> <out folder>
# SAYA_SIGN_IDENTITY  Developer ID; empty signs ad hoc (a dry run, not for users).
# SAYA_NOTARY_KEY     path to the App Store Connect key (.p8); empty skips notarisation.
# SAYA_NOTARY_KEY_ID, SAYA_NOTARY_ISSUER
# No entitlements: the app is not sandboxed, its web view runs JavaScript in Apple's own
# process, and neither program loads code or needs more than the hardened runtime allows.
set -euo pipefail

app=$1
version=$2
out=$3
here=$(cd "$(dirname "$0")" && pwd)
identity=${SAYA_SIGN_IDENTITY:--}
name="SAYA_${version}_universal"
work=$(mktemp -d)
# The image may still be mounted when something fails; it goes before the folder does.
trap 'hdiutil detach -quiet -force "$work/volume" 2>/dev/null || true; rm -rf "$work"' EXIT
mkdir -p "$out"

node "$here/../macos-engine-identifier.mjs" "$app" "$identity"
for signed in "$app" "$app/Contents/MacOS/saya-engine"; do
    # Read whole, then searched: `grep -q` on a pipe can stop codesign and fail by chance.
    shown=$(codesign -dv "$signed" 2>&1)
    grep -Eq 'flags=0x[0-9a-f]+\([^)]*runtime' <<<"$shown" ||
        { echo "no hardened runtime on $signed" >&2; exit 1; }
done

notarise() {
    local answer
    answer=$(xcrun notarytool submit "$1" --wait --timeout 30m \
        --key "$SAYA_NOTARY_KEY" --key-id "$SAYA_NOTARY_KEY_ID" --issuer "$SAYA_NOTARY_ISSUER")
    echo "$answer"
    if ! grep -q 'status: Accepted' <<<"$answer"; then
        id=$(awk '/id:/ { print $2; exit }' <<<"$answer")
        xcrun notarytool log "$id" --key "$SAYA_NOTARY_KEY" \
            --key-id "$SAYA_NOTARY_KEY_ID" --issuer "$SAYA_NOTARY_ISSUER" >&2
        return 1
    fi
}

notarised=${SAYA_NOTARY_KEY:-}
if [ -n "$notarised" ]; then
    ditto -c -k --keepParent "$app" "$work/app.zip"
    notarise "$work/app.zip"
    xcrun stapler staple "$app"
fi

# The update package holds the app as it is now: re-signed and stapled.
COPYFILE_DISABLE=1 tar -czf "$out/$name.app.tar.gz" -C "$(dirname "$app")" "$(basename "$app")"

mkdir "$work/image"
ditto "$app" "$work/image/$(basename "$app")"
ln -s /Applications "$work/image/Applications"
# The volume's own icon needs a flag on the mounted volume, so the image is made writable
# first, flagged, and then compressed.
cp "$here/../../apps/desktop/src-tauri/icons/icon.icns" "$work/image/.VolumeIcon.icns"
hdiutil create -quiet -volname SAYA -srcfolder "$work/image" -format UDRW "$work/rw.dmg"
hdiutil attach -quiet -nobrowse -noautoopen -mountpoint "$work/volume" "$work/rw.dmg"
# Finder's "has a custom icon" flag (0x0400, at byte 8 of the folder's Finder info).
xattr -wx com.apple.FinderInfo "$(printf '%016d0400%044d' 0 0)" "$work/volume"
hdiutil detach -quiet "$work/volume" || { sleep 5; hdiutil detach -quiet -force "$work/volume"; }
hdiutil convert -quiet "$work/rw.dmg" -format UDZO -o "$out/$name.dmg"
if [ "$identity" != - ]; then
    codesign --force --sign "$identity" --timestamp "$out/$name.dmg"
fi

if [ -n "$notarised" ]; then
    notarise "$out/$name.dmg"
    xcrun stapler staple "$out/$name.dmg"
    xcrun stapler validate "$app"
    xcrun stapler validate "$out/$name.dmg"
    spctl --assess --type execute --verbose=2 "$app"
    spctl --assess --type open --context context:primary-signature --verbose=2 "$out/$name.dmg"
else
    echo "NOT notarised: macOS will refuse to open this build on another computer."
fi
