#!/usr/bin/env bash
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GUARD="${SCRIPT_DIR}/git-safety-guard.sh"

failures=0
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
git -C "$TMP" init -q
printf 'tracked\n' > "$TMP/README.md"
git -C "$TMP" -c user.email=t@example.com -c user.name=test add README.md
git -C "$TMP" -c user.email=t@example.com -c user.name=test commit -qm init
git -C "$TMP" branch develop
cd "$TMP" || exit 1

run_case() {
  local expected="$1"
  local cmd="$2"
  local label="$3"
  local payload output decision

  payload=$(jq -nc --arg cmd "$cmd" '{toolCall:{name:"run_command",args:{CommandLine:$cmd}}}')
  output=$(printf '%s' "$payload" | bash "$GUARD")
  decision=$(printf '%s' "$output" | jq -r '.decision // ""')

  if [ "$decision" != "$expected" ]; then
    echo "FAIL: ${label} (cmd='${cmd}'): expected='${expected}', got='${decision}', output='${output}'" >&2
    failures=$((failures + 1))
  else
    echo "PASS: ${label}"
  fi
}

run_raw_case() {
  local expected="$1"
  local payload="$2"
  local label="$3"
  local output decision

  output=$(printf '%s' "$payload" | bash "$GUARD")
  decision=$(printf '%s' "$output" | jq -r '.decision // ""')

  if [ "$decision" != "$expected" ]; then
    echo "FAIL: ${label}: expected='${expected}', got='${decision}', output='${output}'" >&2
    failures=$((failures + 1))
  else
    echo "PASS: ${label}"
  fi
}

# Denied commands
run_case "deny" 'git commit -m "test"' "deny git commit"
run_case "deny" 'git reset --hard HEAD' "deny git reset"
run_case "deny" 'git restore README.md' "deny git restore"
run_case "deny" 'git stash' "deny git stash"
run_case "deny" 'git push origin develop' "deny git push"
run_case "deny" 'git checkout -- README.md' "deny git checkout -- file"
run_case "deny" 'git checkout .' "deny git checkout ."
run_case "deny" 'git checkout HEAD README.md' "deny git checkout HEAD file"
run_case "deny" $'go build ./...\ngit commit -m x' "deny newline git commit"
run_case "deny" $'cd x\ngit push' "deny newline git push"
run_case "deny" '(git push)' "deny parenthesized git push"
run_case "deny" "bash -c 'git push'" "deny bash -c git push"
run_case "deny" "bash -lc 'git push'" "deny bash -lc git push"
run_case "deny" 'git checkout README.md' "deny checkout existing path"
run_case "deny" 'git checkout develop README.md' "deny checkout ref and path"

# Denied chained / wrapped / optioned commands
run_case "deny" 'cd x && git push' "deny chained cd && git push"
run_case "deny" 'echo ok; git commit -m "msg"' "deny chained ; git commit"
run_case "deny" 'true || git reset' "deny chained || git reset"
run_case "deny" 'git status | git stash' "deny piped git stash"
run_case "deny" 'git -C subdir push origin develop' "deny git -C push"
run_case "deny" 'sudo git commit -m "msg"' "deny sudo git commit"

# Allowed commands
run_case "deny" $'echo hi # note\ngit push' "deny after a trailing comment"
run_case "deny" $'# don\'t panic\ngit push' "deny after a comment line"
run_case "deny" $'cd x\n\ngit push' "deny after a blank line"
run_case "deny" $'(true)\ngit push' "deny after a closing parenthesis and newline"
run_case "deny" 'if true; then git push; fi' "deny inside a shell conditional"
run_case "deny" '! git push' "deny negated command"
run_case "allow" $'# git push\ngit status' "allow commented-out git push"
run_case "deny" $'echo hi # don\'t\ngit push' "deny after an unbalanced apostrophe"
run_case "deny" $'cd x && git push # don\'t' "deny chained push with an unbalanced apostrophe"
run_case "allow" $'echo hi # don\'t\ngit status' "allow safe git after an unbalanced apostrophe"
run_case "allow" 'git status' "allow git status"
run_case "allow" 'git diff' "allow git diff"
run_case "allow" 'git checkout -b feature/example' "allow git checkout -b"
run_case "allow" 'git checkout develop' "allow checkout branch"
run_case "allow" 'git checkout -b x' "allow checkout new branch"
run_case "allow" 'git checkout -b x origin/develop' "allow checkout branch from ref"
run_case "allow" $'echo "literal\ngit push"' "allow quoted multiline git push"
run_case "allow" 'go test ./...' "allow non-git go test"
run_case "allow" 'ls -la' "allow non-git ls"
run_case "allow" 'echo "git push"' "allow echo containing git push"

# Input shape edge cases
run_raw_case "deny" '{"toolCall":{"name":"run_command","args":{"commandLine":"git push"}}}' "deny camelCase commandLine"
run_raw_case "deny" '{"toolCall":{"name":"run_command","args":{"command_line":"git push"}}}' "deny snake_case command_line"
run_raw_case "allow" '{"toolCall":{"name":"read_file","args":{"CommandLine":"git push"}}}' "allow non-run_command tool"
run_raw_case "allow" '' "allow empty stdin"
run_raw_case "allow" '{invalid json' "allow invalid json"

# Shared shell lexer regressions.
run_case "deny" $'git checkout \\\n  -- README.md' "deny continued checkout"
run_case "deny" $'cd . && \\\ngit push' "deny push after continued chain"
run_case "deny" 'git push 2>&1 | tail -3' "deny push before merged stderr pipeline"
run_case "allow" 'git checkout develop 2>/dev/null' "allow checkout with stderr redirection"
run_case "allow" 'git checkout develop 2>&1 | tail -3' "allow checkout pipeline"
run_case "allow" 'git checkout -b x origin/develop 2>&1' "allow checkout branch with merged stderr"
run_case "allow" 'git checkout develop # switch' "allow checkout trailing comment"
run_case "allow" 'git checkout -b x # new branch' "allow branch trailing comment"
run_case "allow" $'cat > d.md <<\'EOF\'\ngit commit -m x\nEOF' "allow heredoc mentioning commit"

if [ "$failures" -ne 0 ]; then
  echo "Total failures: ${failures}" >&2
  exit 1
fi
echo "All git-safety-guard tests passed."
