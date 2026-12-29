#!/usr/bin/env bash
# Self-test for go-format-guard.sh, run against a throwaway repo in a temp dir.
#
# Every case comes in a pair: one input that must be blocked and one that must
# not. A guard tested only on the failing input passes just as happily when it
# blocks everything, which would get it switched off within a day.
set -uo pipefail

# Minimal-path acceptance runs omit the user's local jq directory as well as
# goimports. Keep jq available to exercise the hook, while leaving goimports
# absent from the PATH seen by the hook.
if ! command -v jq >/dev/null 2>&1 && [ -x "$HOME/.local/bin/jq" ]; then
  PATH="$HOME/.local/bin:/usr/bin:/bin"
  export PATH
fi

HOOK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/go-format-guard.sh"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cd "$TMP" || exit 1
git init -q .
git config user.email t@example.com
git config user.name test

fail=0
# run <expect: block|pass> <description> <command>
run() {
  local expect=$1 desc=$2 cmd=$3 out
  out=$(printf '{"tool_input":{"command":%s}}' "$(printf '%s' "$cmd" | jq -Rs .)" | bash "$HOOK")
  local blocked=pass
  # A guard denies one tool call; it must never use the `continue:false` kill
  # switch, which ends the whole turn and whose stopReason is never shown to
  # Claude. Assert the shape, not just "something was refused".
  printf '%s' "$out" | grep -q '"permissionDecision": *"deny"' && blocked=block
  if printf '%s' "$out" | grep -q '"continue" *: *false'; then
    printf '  FAIL  %s: hook used the continue:false kill switch\n' "$desc"
    fail=1
  fi
  if [ "$blocked" = "$expect" ]; then
    printf '  ok    %s (%s)\n' "$desc" "$expect"
  else
    printf '  FAIL  %s: expected %s, got %s -- %s\n' "$desc" "$expect" "$blocked" "$out"
    fail=1
  fi
}

echo 'go-format-guard:'
# Check the missing-tool path even when the tool is installed locally.
mkdir -p "$TMP/minimal-bin"
for tool in bash git jq cat dirname grep; do ln -s "$(command -v "$tool")" "$TMP/minimal-bin/$tool"; done
printf 'package fixture\n' > missing-tool.go
git add missing-tool.go
saved_path=$PATH; PATH="$TMP/minimal-bin"
run block 'missing formatter denies staged file' 'git commit -m x'
PATH=$saved_path
git read-tree --empty

# goimports gate compares the staged blob. An unstaged working-tree edit cannot
# change the commit's formatting decision.
if ! command -v goimports >/dev/null 2>&1; then
  printf 'skip  goimports formatting/syntax cases: goimports is not installed\n'
  git read-tree --empty
  printf 'package fmtfixture\n' > missing.go
  git add missing.go
  out=$(printf '{"tool_input":{"command":"git commit -m x"}}' | bash "$HOOK")
  printf '%s' "$out" | grep -q 'goimports is not installed' || { echo 'FAIL missing goimports was not denied'; exit 1; }
  echo '  ok    missing goimports denies staged Go file'
  exit "$fail"
fi
git read-tree --empty
printf 'package fmtfixture\n\nimport (\n"strings"\n"fmt"\n)\n\nfunc f() { fmt.Println(strings.TrimSpace(" x ")) }\n' > staged.go
goimports -local github.com/yuta-yoshinaga/go_trumpcards -w staged.go
git add staged.go
run pass 'formatted staged Go file' 'git commit -m "x"'

printf 'package fmtfixture\n\nimport (\n"strings"\n"fmt"\n)\n\nfunc f() { fmt.Println(strings.TrimSpace(" x ")) }\n' > staged.go
git add staged.go
run block 'unformatted staged Go file' 'git commit -m "x"'

printf 'package fmtfixture\nfunc broken( {\n' > syntax.go
git add syntax.go
run block 'syntax error in staged Go file cannot be verified' 'git commit -m "x"'
git rm --cached -q syntax.go

goimports -local github.com/yuta-yoshinaga/go_trumpcards -w staged.go
git add staged.go
printf 'package fmtfixture\n\nimport "fmt"\n' > staged.go
run pass 'unstaged formatting change does not affect staged blob' 'git commit -m "x"'

exit "$fail"
