#!/usr/bin/env bash
# Self-test for git-restore-guard.sh, run against a throwaway repo in a temp dir.
#
# Every case comes in a pair: one input that must be blocked and one that must
# not. A guard tested only on the failing input passes just as happily when it
# blocks everything, and this one blocks a command people legitimately use, so
# the "must not fire" half is the half that keeps it installed.
set -uo pipefail

HOOK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/git-restore-guard.sh"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cd "$TMP" || exit 1
git init -q .
git config user.email t@example.com
git config user.name test

printf 'clean\n' > clean.txt
printf 'readme\n' > README.md
printf 'dirty\n' > dirty.txt
printf 'spaced\n' > 'has space.txt'
printf 'staged\n' > staged.txt
mkdir -p docs
mkdir -p internal
printf 'nested\n' > docs/nested.txt
git add -A >/dev/null
git commit -qm init

# README.md has tracked uncommitted changes for the required command cases.
printf 'readme edited\n' > README.md

# dirty.txt has an unstaged edit; staged.txt has a staged one; docs/nested.txt dirty.
printf 'dirty edited\n' > dirty.txt
printf 'staged edited\n' > staged.txt && git add staged.txt
printf 'nested edited\n' > docs/nested.txt
printf 'spaced edited\n' > 'has space.txt'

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

echo 'git-restore-guard:'

# --- not our business ----------------------------------------------------
run pass 'unrelated command'                'git status'
run pass 'branch-switching checkout'        'git checkout -b feature/x'
run pass 'plain checkout of a branch'       'git checkout develop'

# --- the destructive forms, on files that would actually lose work --------
run block 'checkout -- <dirty file>'        'git checkout -- dirty.txt'
run block 'checkout -- <dirty nested file>' 'git checkout -- docs/nested.txt'
run block 'checkout <ref> -- <dirty file>'  'git checkout HEAD -- dirty.txt'
run block 'restore <dirty file>'            'git restore dirty.txt'
run block 'restore followed by unrelated command' 'git restore dirty.txt; go test ./...'
run block 'checkout then status'             'git checkout -- dirty.txt; git status'
run block 'checkout dirty path without separator' 'git checkout dirty.txt'
run block 'checkout dot without separator'   'git checkout .'
run block 'checkout HEAD then dirty path'    'git checkout HEAD dirty.txt'
run block 'restore with git -C'              "git -C '$TMP' restore dirty.txt"
run block 'restore in parentheses'           '(git restore dirty.txt)'
run block 'restore after cd'                 'cd internal && git restore ../dirty.txt'
run block 'staged then worktree restore'     'git restore --staged dirty.txt && git restore dirty.txt'
run block 'restore on second line'           $'go test ./...\ngit restore dirty.txt'
run block 'checkout -- . with dirt present' 'git checkout -- .'
run block 'restore --staged --worktree'     'git restore --staged --worktree dirty.txt'
run block 'restore combined short flags'     'git restore -SW dirty.txt'
run block 'a dirty path among clean ones'   'git checkout -- clean.txt dirty.txt'

# A staged-only change is still overwritten by `git checkout --`, so it counts.
run block 'checkout -- <staged-only file>'  'git checkout -- staged.txt'

# --- quoted paths -------------------------------------------------------
# Plain word splitting turns "has space.txt" into two tokens that match nothing,
# so git reports both clean and the guard fails OPEN on a genuinely dirty file.
run block 'checkout -- "<dirty path with space>"'  'git checkout -- "has space.txt"'
run block "checkout -- '<dirty path with space>'"  "git checkout -- 'has space.txt'"
run block 'restore "<dirty path with space>"'      'git restore "has space.txt"'
run block 'quoted dirty path alongside a clean one' 'git checkout -- clean.txt "has space.txt"'

# Unparseable input must fail closed, not silently allow.
run block 'unbalanced quote'                       'git checkout -- "has space.txt'

# --- shapes that hide the command from a naive tokenizer ------------------
run block 'after a trailing comment'    $'echo hi # note\ngit restore dirty.txt'
run block 'after a comment line'        $'# don\'t panic\ngit restore dirty.txt'
run block 'after a blank line'          $'echo hi\n\ngit restore dirty.txt'
run block 'inside a shell conditional'  'if true; then git restore dirty.txt; fi'
run block 'behind a git global option'  'git --no-pager restore dirty.txt'
run block 'relative -C after cd'        'cd docs && git -C .. restore dirty.txt'
run block 'forced switch over dirt'     'git checkout -f HEAD'
run pass  'commented-out restore'       $'# git restore dirty.txt\necho hi'

run block 'after an escaped quote in a string' $'echo "a \\" # b"\ngit restore dirty.txt'
run block 'after an escaped quote outside one' $'echo it\\\'s\ngit restore dirty.txt'
run pass  'escaped quotes in a message' 'git commit -m "say \"git restore .\" # note"'

# --- the same commands where nothing would be lost -----------------------
run pass 'checkout -- <clean file>'         'git checkout -- clean.txt'
run pass 'restore <clean file>'             'git restore clean.txt'
run pass 'restore --staged only (index)'    'git restore --staged dirty.txt'
run pass 'restore short index flag only'    'git restore -S dirty.txt'
run pass 'restore only untracked directory' 'git restore absent-dir'
run pass 'commit message mentions restore'  'git commit -m "docs: explain git restore ."'
run pass 'heredoc body mentions restore'    $'cat <<\'EOF\'\ngit restore dirty.txt\nEOF'
run pass 'checkout clean file without separator' 'git checkout clean.txt'
run pass 'checkout -- <untracked path>'     'git checkout -- nosuchfile.txt'

# Shared shell lexer regressions.
mkdir -p sub
run block 'continued restore' $'git restore \\\n  README.md'
run block 'continued checkout' $'git checkout \\\n  -- README.md'
run block 'restore after continued chain' $'cd . && \\\ngit restore README.md'
run block 'restore after git top-level cd' 'cd "$(git rev-parse --show-toplevel)" && git restore README.md'
run block 'restore after git top-level cd from subdirectory' 'cd sub && cd "$(git rev-parse --show-toplevel)" && git restore README.md'
run block 'restore after parenthesized cd' '(cd sub && ls); git restore README.md'
run block 'restore after here-string' $'cat <<< "hi"\ngit restore README.md'
run block 'restore after arithmetic shift' $'echo $((1<<2))\ngit restore README.md'
run block 'restore before redirect pipeline' 'git restore README.md 2>&1 | tail -3'
run block 'restore after timeout prefix' 'timeout 5 git restore README.md'
run pass 'newline in commit message and comment' $'git commit -m "docs: explain git checkout\n\n#12"'
run pass 'checkout with trailing comment' "git checkout develop # don't stay here"
run pass 'ANSI quoted commit message with escaped quote' "git commit -m \$'don\\'t use git restore'"
run pass 'checkout pipeline with merged stderr' 'git checkout develop 2>&1 | tail -3'
run pass 'checkout value flag is not force' 'git checkout -bfix'

# Without Python, grep-only fallback still rejects destructive Git commands.
MINBIN="$TMP/minbin"
mkdir -p "$MINBIN"
for tool in bash git jq grep cat; do
  ln -s "$(command -v "$tool")" "$MINBIN/$tool"
done
run_no_python() {
  local expect=$1 desc=$2 cmd=$3 out blocked=pass
  out=$(printf '{"tool_input":{"command":%s}}' "$(printf '%s' "$cmd" | "$MINBIN/jq" -Rs .)" | PATH="$MINBIN" "$MINBIN/bash" "$HOOK")
  printf '%s' "$out" | "$MINBIN/grep" -q '"permissionDecision": *"deny"' && blocked=block
  if [ "$blocked" != "$expect" ]; then
    printf '  FAIL  %s: expected %s, got %s -- %s\n' "$desc" "$expect" "$blocked" "$out"
    fail=1
  else
    printf '  ok    %s (%s)\n' "$desc" "$expect"
  fi
}
run_no_python block 'pythonless restore is denied' 'git restore f'
run_no_python block 'pythonless checkout after git -C is denied' 'git -C sub checkout -- f'
run_no_python pass 'pythonless git status passes' 'git status'
run_no_python pass 'pythonless ls passes' 'ls'

if [ "$fail" -ne 0 ]; then
  echo 'git-restore-guard: FAILED'
  exit 1
fi
echo 'git-restore-guard: all cases passed'
