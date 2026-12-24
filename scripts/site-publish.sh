#!/usr/bin/env bash
# Copies the pages in <pages> onto the gh-pages branch of <remote>, next to what the update feed
# keeps there. It only adds and overwrites the pages' own files: nothing on the branch is ever
# removed, so a page that is no longer wanted has to be taken off the branch by hand.
#
#     site-publish.sh <pages> <remote>     (run in an empty folder)
set -euo pipefail

pages=$(cd "$1" && pwd)
remote=$2

# The feed's own places. Compared without case: a second spelling must not get near them.
shopt -s dotglob nullglob
for entry in "$pages"/*; do
    case $(basename "$entry" | tr '[:upper:]' '[:lower:]') in
        updates | releases | cname | .git)
            echo "the pages may not hold $(basename "$entry"): it belongs to the update feed" >&2
            exit 1
            ;;
    esac
done

git init -q .
git remote add origin "$remote"
# 0: the branch is there. 2: not yet. Anything else: stop.
found=0
git ls-remote --exit-code --heads origin gh-pages >/dev/null || found=$?
case $found in
    0)
        git fetch -q --depth=1 origin gh-pages
        git switch -q -C gh-pages FETCH_HEAD
        ;;
    2) git switch -q --orphan gh-pages ;;
    *) exit "$found" ;;
esac
cp -R "$pages"/. .
touch .nojekyll
git add -A
if git diff --cached --quiet; then exit 0; fi
# Once more, on what would actually be committed.
if git diff --cached --name-only | grep -qiE '^(updates/|releases/|cname$)'; then
    echo "refusing to change the update feed" >&2
    exit 1
fi
git -c user.name=release -c user.email=release@users.noreply.github.com commit -qm "site: publish"
git push -q origin gh-pages
