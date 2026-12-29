#!/usr/bin/env bash
set -euo pipefail
base=$(mktemp -d)
trap 'rm -rf "$base"' EXIT
script=$(dirname "$0")/../../scripts/shared-hooks.sh
src=$base/source dst=$base/dest
mkdir -p "$src/.claude/hooks/lib" "$src/scripts" "$dst"
sha=0123456789012345678901234567890123456789
export SHARED_HOOKS_SOURCE=$src SHARED_HOOKS_ROOT=$dst
printf 'def commands(): pass\n' > "$src/.claude/hooks/lib/shell_segments.py"
printf '#!/bin/sh\necho original\n' > "$src/scripts/example.sh"
printf '.claude/hooks/lib/shell_segments.py\nscripts/example.sh\n.claude/hooks/shared-hooks.manifest\n' > "$src/.claude/hooks/shared-hooks.manifest"
fail() { if "$@" >"$base/out" 2>&1; then echo "unexpected success: $*" >&2; exit 1; fi; }
# A check can fail for the wrong reason, so each case names the message it expects.
says() { grep -F -- "$1" "$base/out" >/dev/null || { echo "missing message: $1" >&2; cat "$base/out" >&2; exit 1; }; }
named_failure() { fail bash "$script" check; says "$1"; }
fail bash "$script" check
for bad in short ABCDEF0123456789012345678901234567890123 tag ''; do fail bash "$script" sync "$bad"; done
bash "$script" sync "$sha"
bash "$script" check
chmod 751 "$dst/.claude/hooks/lib/shell_segments.py"
bash "$script" sync "$sha"
test "$(stat -c %a "$dst/.claude/hooks/lib/shell_segments.py")" = 751
bash "$script" check
test "$(cat "$dst/scripts/shared-hooks.conf")" = "commit=$sha"
test -x "$dst/scripts/example.sh"
printf x >> "$dst/scripts/example.sh"; named_failure "scripts/example.sh: differs"
cp "$src/scripts/example.sh" "$dst/scripts/example.sh"
rm "$dst/scripts/example.sh"; named_failure "scripts/example.sh: missing"
chmod +x "$src/scripts/example.sh"
ln -s "$src/scripts/example.sh" "$dst/scripts/example.sh"; named_failure "scripts/example.sh: symlink"
rm "$dst/scripts/example.sh"; cp "$src/scripts/example.sh" "$dst/scripts/example.sh"; chmod -x "$dst/scripts/example.sh"; named_failure "scripts/example.sh: not executable"
chmod +x "$dst/scripts/example.sh"
rm "$src/scripts/example.sh"
cp -a "$dst" "$base/before"
fail bash "$script" sync "$sha"
diff -r "$dst" "$base/before"
fail bash "$script" check
cp "$dst/scripts/example.sh" "$src/scripts/example.sh"
mkdir -p "$dst/.agents/hooks"
for expr in 'module.tokens()' 'module.segments()' 'other.tokens()' 'from shell_segments import tokens'; do
  printf 'import shell_segments as module\nimport shell_segments as other\n%s\n' "$expr" > "$dst/.agents/hooks/extra.py"
  named_failure .agents/hooks/extra.py
done
# An import list may span lines.
printf 'from shell_segments import (\n    commands,  # still there\n    tokens as t,\n)\n' > "$dst/.agents/hooks/extra.py"
named_failure 'extra.py:3 tokens'
printf 'from shell_segments import (\n    commands,\n)\nimport shell_segments\nPATH = "lib/shell_segments.py"\n' > "$dst/.agents/hooks/extra.py"
bash "$script" check
# A hook that cannot be read cannot be inspected.
printf 'import shell_segments \377\n' > "$dst/.agents/hooks/extra.py"
named_failure 'extra.py: cannot read'
printf 'import shell_segments as module\nmodule.commands()\n' > "$dst/.agents/hooks/extra.py"
mkdir -p "$dst/.claude/hooks/lib/__pycache__" "$dst/.agents/hooks/__pycache__"
printf '\313' > "$dst/.claude/hooks/lib/__pycache__/cached.pyc"
printf '\313' > "$dst/.agents/hooks/__pycache__/cached.pyc"
bash "$script" check
printf '\313' > "$dst/.claude/hooks/other.sh"
named_failure 'other.sh: cannot read'
rm "$dst/.claude/hooks/other.sh"
printf 'import shell_segments as module\nmodule.commands()\n' > "$dst/.agents/hooks/extra.py"
bash "$script" check
printf '# path: .claude/hooks/lib/shell_segments.py\n' > "$dst/.agents/hooks/extra.py"
bash "$script" check
printf 'unknown shell_segments reference\n' > "$dst/.agents/hooks/extra.py"
named_failure .agents/hooks/extra.py
rm "$dst/.agents/hooks/extra.py"
cp "$src/.claude/hooks/shared-hooks.manifest" "$base/manifest"
# Every path below exists in the source, so only the manifest rules can reject it.
printf 'same\n' > "$src/same"
for bad in '../source/same' 'scripts/../same' "$src/same" $'same\nsame' '' '# only a comment'; do
  printf '%s\n' "$bad" > "$src/.claude/hooks/shared-hooks.manifest"
  fail bash "$script" sync "$sha"
  says manifest
done
rm "$src/same"
cp "$base/manifest" "$src/.claude/hooks/shared-hooks.manifest"
# A file that cannot be written must leave every other file as it was.
printf 'scripts/example.sh\nblocked/file\n.claude/hooks/shared-hooks.manifest\n' > "$src/.claude/hooks/shared-hooks.manifest"
printf 'new\n' >> "$src/scripts/example.sh"
mkdir "$src/blocked"; printf x > "$src/blocked/file"; printf 'not a folder\n' > "$dst/blocked"
cp -a "$dst" "$base/before-write"
fail bash "$script" sync "$sha"
diff -r "$dst" "$base/before-write"
rm -r "$src/blocked" "$dst/blocked"
# Replacing the running script must not interrupt installation.
mkdir -p "$src/scripts" "$dst/scripts"
cp "$script" "$dst/scripts/shared-hooks.sh"
printf '#!/bin/sh\necho replacement\n' > "$src/scripts/shared-hooks.sh"
printf 'scripts/shared-hooks.sh\n.claude/hooks/shared-hooks.manifest\n' > "$src/.claude/hooks/shared-hooks.manifest"
cp "$src/.claude/hooks/shared-hooks.manifest" "$base/manifest.replacing"
bash "$dst/scripts/shared-hooks.sh" sync "$sha"
test "$(cat "$dst/scripts/shared-hooks.conf")" = "commit=$sha"
cmp "$src/scripts/shared-hooks.sh" "$dst/scripts/shared-hooks.sh"
# Without SHARED_HOOKS_ROOT, the root is the repository that holds the script.
own=$base/own
mkdir -p "$own/scripts" "$own/sub"
cp "$script" "$own/scripts/shared-hooks.sh"
printf '.claude/hooks/shared-hooks.manifest\n' > "$src/.claude/hooks/shared-hooks.manifest"
(unset SHARED_HOOKS_ROOT; cd "$own/sub" && bash ../scripts/shared-hooks.sh sync "$sha")
test -f "$own/scripts/shared-hooks.conf"
cp "$base/manifest.replacing" "$src/.claude/hooks/shared-hooks.manifest"
# Exercise network URL construction and failures without network access.
mkdir "$base/bin"
cat > "$base/bin/curl" <<'CURL'
#!/usr/bin/env bash
url=${!#}
printf '%s\n' "$url" >> "$CURL_LOG"
[ "${CURL_FAIL:-0}" = 0 ] || exit 1
case $url in *"${CURL_FAIL_ON:-no such path}") exit 22 ;; esac
cp "$CURL_SOURCE/${url#*/*/*/*/*/*/}" /dev/stdout
CURL
chmod +x "$base/bin/curl"
export PATH="$base/bin:$PATH" CURL_LOG="$base/urls" CURL_SOURCE="$src"
unset SHARED_HOOKS_SOURCE
bash "$script" sync "$sha"
grep -F "/$sha/.claude/hooks/shared-hooks.manifest" "$CURL_LOG" >/dev/null
grep -F "/$sha/scripts/shared-hooks.sh" "$CURL_LOG" >/dev/null
# One file that cannot be fetched must not be installed as an empty file.
cp -a "$dst" "$base/before-curl"
CURL_FAIL_ON=scripts/shared-hooks.sh fail bash "$script" sync "$sha"
says scripts/shared-hooks.sh
diff -r "$dst" "$base/before-curl"
export CURL_FAIL=1
fail bash "$script" sync "$sha"
fail bash "$script" check
echo 'shared-hooks tests passed'
