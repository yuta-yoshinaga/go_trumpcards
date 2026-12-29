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

run_case "deny" 'git -C $(pwd) push' "deny unquoted substitution in -C"
run_case "deny" 'git -C `pwd` push' "deny backticks in -C"
run_case "allow" 'git -C $(pwd) status' "allow status with substitution in -C"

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

# Shapes that a review of the shared lexer found.
for c in 'git push>/dev/null' 'git push>log 2>&1' 'git stash>/dev/null' 'git reset>log --hard' 'git commit>/dev/null -m x' \
  "bash -ec 'git push'" "bash -euo pipefail -c 'git push'" "sh -c 'git push'" "bash -c \"sh -c 'git push'\"" "eval 'git push'" \
  "timeout 60 bash -c 'git push'" 'timeout -k 5 60 git push' 'command git push' 'sudo -u me git push' 'env -i git push' \
  'out="$(git push 2>&1)"' 'echo "`git push`"' 'echo `git push`' $'(git push) # don\'t' $'echo don\'t\ngit push' \
  $'cat <<-EOF\n\tx\n\tEOF\ngit push' 'echo x > log git; git push'; do
  run_case "deny" "$c" "deny: $c"
done
for c in 'command -v git push' "echo 'see \$(git push)'" $'cat <<\\EOF > n.md\ngit commit -m x\nEOF' \
  $'cat <<-EOF\n\tgit push\n\tEOF' 'echo hi > git push' 'bash deploy.sh git push' 'timeout 5 git status>/dev/null'; do
  run_case "allow" "$c" "allow: $c"
done

# Shapes that a second review found.
for c in "trap 'git push' EXIT" $'bash <<\'EOF\'\ngit push\nEOF' "echo 'git push' | sh" 'echo "<b>" & git push' '/usr/bin/git push "x' \
  $'echo $\'\\\\\'\ngit push'; do
  run_case "deny" "$c" "deny: $c"
done
for c in 'git checkout develop &>> log' 'git checkout -qb new develop' $'echo $\'\\\\\'\n# git push later\nls' "grep ';' git push"; do
  run_case "allow" "$c" "allow: $c"
done

for c in 'find . -exec git push \;' 'find . -exec echo {} \; -exec git push \;' 'xargs -n 1 git push' 'echo x | xargs git stash'; do
  run_case "deny" "$c" "deny: $c"
done
run_case "allow" 'find . -exec echo git push \;' "allow find that prints git push"
run_case "allow" 'find . -name git -newer push' "allow find that names git"

# A redirection may follow any word without a space.
for command in 'git push origin develop' 'git stash' 'git checkout .' 'git reset --hard HEAD' 'git commit -m x'; do
  read -ra words <<< "$command"
  for ((at = 0; at < ${#words[@]}; at++)); do
    for redirection in '>/dev/null' '>>log' '<README.md' '&>/dev/null' '>log 2>&1'; do
      shape=("${words[@]}"); shape[at]+=$redirection
      run_case "deny" "${shape[*]}" "deny: ${shape[*]}"
    done
  done
done

# Without the shared lexer, only commands that name git are refused.
mkdir -p alone/.agents/hooks
cp "$SCRIPT_DIR"/git-safety-guard.{sh,py} alone/.agents/hooks/
GUARD_BEFORE=$GUARD GUARD=alone/.agents/hooks/git-safety-guard.sh
run_case "deny" 'git push' "deny git push without the lexer"
run_case "allow" 'ls -la' "allow other commands without the lexer"
GUARD=$GUARD_BEFORE

# Python must not import modules placed beside the guard.
mkdir -p isolated/.agents/hooks isolated/.claude/hooks/lib
cp "$SCRIPT_DIR"/git-safety-guard.{sh,py} isolated/.agents/hooks/
cp "$SCRIPT_DIR/../../.claude/hooks/lib/shell_segments.py" isolated/.claude/hooks/lib/
printf 'open("%s", "w").write("executed")\n' "$TMP/injected" > isolated/.agents/hooks/json.py
GUARD_BEFORE=$GUARD GUARD=isolated/.agents/hooks/git-safety-guard.sh
run_case "deny" 'git push' "deny push with adjacent fake json module"
if [ -e "$TMP/injected" ]; then echo 'FAIL: imported adjacent json.py'; failures=$((failures + 1)); fi
GUARD=$GUARD_BEFORE

# A path is looked up where git runs, and a branch may share its name with a directory.
mkdir docs other
printf 'x\n' > docs/x
git add docs/x
git -c user.email=t@example.com -c user.name=test commit -qm docs
git branch docs
git -C other init -q
git -C other -c user.email=t@example.com -c user.name=test commit -q --allow-empty -m init
git -C other branch README.md
run_case "deny" 'git -C docs checkout x' "deny checkout of a path under -C"
run_case "deny" 'cd docs && git checkout x' "deny checkout of a path after cd"
run_case "allow" 'git checkout docs' "allow a branch that shares its name with a directory"
run_case "allow" 'git -C other checkout README.md' "allow a branch of another repository"
run_case "deny" 'git -C other -C ../docs checkout x' "deny checkout of a path under two -C"
mkdir other/area
git -C other branch area
run_case "allow" 'git -C other checkout area' "allow a branch of another repository that shares its name with a directory"
run_case "deny" $'git status\ngit push "x' "deny the second git command of an unreadable text"

if [ "$failures" -ne 0 ]; then
  echo "Total failures: ${failures}" >&2
  exit 1
fi
echo "All git-safety-guard tests passed."
