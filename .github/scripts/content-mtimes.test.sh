#!/usr/bin/env bash
# Tests for content-mtimes.py.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/content-mtimes.py"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }
stamp() { stat -c '%y' "$work/$1"; }

git init -q "$work"
cd "$work"
git config user.email test@example.com
git config user.name test
mkdir dir
echo one > dir/a.txt
echo same > b.txt
git add dir/a.txt b.txt
git commit -qm first
mkdir "$work/child"
git -C "$work/child" init -q
git -C "$work/child" config user.email test@example.com
git -C "$work/child" config user.name test
echo nested > "$work/child/nested.txt"
git -C "$work/child" add nested.txt
git -C "$work/child" commit -qm child
git -c protocol.file.allow=always submodule add -q "$work/child" submodule
git commit -qm 'add submodule gitlink'

python3 -I "$script" > /dev/null
file=$(stamp dir/a.txt); dir=$(stamp dir); other=$(stamp b.txt)

# A checkout stamps the current time; the same content must get its time back.
touch dir/a.txt b.txt dir
[ "$(stamp dir/a.txt)" != "$file" ] || fail "touch did not change the time, so this test proves nothing"
python3 -I "$script" > /dev/null
[ "$(stamp dir/a.txt)" = "$file" ] || fail "equal content got a different time"
[ "$(stamp dir)" = "$dir" ] || fail "an equal directory got a different time"

# An edit of the same size must look new, and so must its directory.
echo two > dir/a.txt
git add dir/a.txt
git commit -qm second
python3 -I "$script" > /dev/null
[ "$(stamp dir/a.txt)" != "$file" ] || fail "an edit of the same size kept its time"
[ "$(stamp dir)" != "$dir" ] || fail "the directory of an edited file kept its time"
[ "$(stamp b.txt)" = "$other" ] || fail "an untouched file got a different time"

# Go rejects files modified moments ago, so the time must be in the past.
[ "$(stat -c '%Y' dir/a.txt)" -lt "$(($(date +%s) - 86400))" ] || fail "the time is not in the past"

echo dirty > b.txt
if python3 -I "$script" > /dev/null 2>&1; then fail "a dirty tree was stamped"; fi

echo "ok content-mtimes"
