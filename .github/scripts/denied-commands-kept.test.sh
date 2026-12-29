#!/usr/bin/env bash
set -euo pipefail
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$tmp" init -q
mkdir -p "$tmp/.claude/hooks"
printf '[{"guard":"a","command":"x"}]\n' > "$tmp/.claude/hooks/denied-commands.json"
blob=$(git -C "$tmp" hash-object -w "$tmp/.claude/hooks/denied-commands.json")
tree=$(printf '100644 blob %s\tdenied-commands.json\n' "$blob" | git -C "$tmp" mktree)
tree=$(printf '040000 tree %s\thooks\n' "$tree" | git -C "$tmp" mktree)
tree=$(printf '040000 tree %s\t.claude\n' "$tree" | git -C "$tmp" mktree)
base=$(printf 'tree %s\nauthor test <t@example.com> 0 +0000\ncommitter test <t@example.com> 0 +0000\n\nbase\n' "$tree" | git -C "$tmp" hash-object -t commit -w --stdin)
env GIT_DIR="$tmp/.git" GIT_WORK_TREE="$tmp" bash "$root/.github/scripts/denied-commands-kept.sh" "$base"
printf '[]\n' > "$tmp/.claude/hooks/denied-commands.json"
if env GIT_DIR="$tmp/.git" GIT_WORK_TREE="$tmp" bash "$root/.github/scripts/denied-commands-kept.sh" "$base" > /dev/null 2>&1; then
  echo 'missing entry was accepted' >&2; exit 1
fi
printf 'invalid\n' > "$tmp/.claude/hooks/denied-commands.json"
if env GIT_DIR="$tmp/.git" GIT_WORK_TREE="$tmp" bash "$root/.github/scripts/denied-commands-kept.sh" "$base" > /dev/null 2>&1; then
  echo 'invalid JSON was accepted' >&2; exit 1
fi
if env GIT_DIR="$tmp/.git" GIT_WORK_TREE="$tmp" bash "$root/.github/scripts/denied-commands-kept.sh" bad-ref > /dev/null 2>&1; then
  echo 'invalid ref was accepted' >&2; exit 1
fi
empty_tree=$(git -C "$tmp" mktree </dev/null)
empty_base=$(printf 'tree %s\nauthor test <t@example.com> 0 +0000\ncommitter test <t@example.com> 0 +0000\n\nempty\n' "$empty_tree" | git -C "$tmp" hash-object -t commit -w --stdin)
env GIT_DIR="$tmp/.git" GIT_WORK_TREE="$tmp" bash "$root/.github/scripts/denied-commands-kept.sh" "$empty_base" | grep -q 'base has no'
echo 'denied-commands-kept: passed'
