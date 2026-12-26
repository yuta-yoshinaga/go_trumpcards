#!/usr/bin/env bash
# Self-test for commit-sanity.sh, run against a throwaway repo in a temp dir.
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

HOOK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/commit-sanity.sh"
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

echo 'commit-sanity:'

run pass 'non-commit command is ignored' 'git status'
printf 'tracked fixture\n' > README.md
git add README.md
run pass 'message containing -a is allowed' 'git commit -m "add all files"'
run pass 'message containing -a flag is allowed' 'git commit -m "fix -a flag"'
run pass 'attached message with a is allowed' 'git commit -mmessage'
run pass 'short attached message with a is allowed' 'git commit -m"message a"'
run pass 'tracked path used as option value is allowed' 'git commit --author README.md -m x'
run pass 'amend remains allowed' 'git commit --amend --no-edit'
run pass 'chained push after commit is allowed' 'git commit -m x && git push'
run pass 'heredoc commit message is allowed' 'git commit -m "$(cat <<'"'"'EOF'"'"'
body
EOF
)"'
git read-tree --empty
run block 'commit -a is denied' 'git commit -a -m x'
run block 'commit -am is denied' 'git commit -am x'
run block 'commit -qam is denied' 'git commit -qam x'
run block 'commit --all is denied' 'git commit --all -m x'
run block 'commit --include is denied' 'git commit -i -m x'
run block 'commit --include long option is denied' 'git commit --include -m x'
run block 'commit --only is denied' 'git commit --only -m x'
run block 'commit --patch is denied' 'git commit -p -m x'
run block 'commit --patch long option is denied' 'git commit --patch -m x'
run block 'commit message then path is denied' 'git commit -m x README.md'
run block 'commit separator then path is denied' 'git commit -m x -- README.md'

# --- empty index ---------------------------------------------------------
run block 'commit with nothing staged' 'git commit -m "x"'
run pass  'amend with nothing staged' 'git commit --amend --no-edit'
run pass  'explicit --allow-empty' 'git commit --allow-empty -m "x"'

# --- clean staged content (false-positive control) ------------------------
printf 'const a = 1;\n' > clean.txt
cat > underline.md <<'EOF'
Heading
=======

Body text with <<< and >>> in prose.
EOF
git add clean.txt underline.md
run pass 'clean staged content, incl. a Markdown === underline' 'git commit -m "x"'

# --- option parsing edge cases --------------------------------------------
run block '-am with a multi-line message' $'git commit -am "title\n\nbody"'
run pass  'multi-line message'            $'git commit -m "title\n\nbody -a line"'
run pass  'message equal to a tracked path' 'git commit -qm clean.txt'
run pass  'next line is another command'  $'git commit -m x\nls -a clean.txt'

# --- conflict markers -----------------------------------------------------
# Written with printf rather than a heredoc on purpose. A heredoc puts the marker at column 0
# of THIS file, and this file gets committed like any other -- the guard would then block every
# commit that touches its own test. The fixture on disk is byte-identical either way; only the
# test source differs, and here no line begins with a marker.
printf '<<<<<<< HEAD\nconst a = 1;\n=======\nconst a = 2;\n>>>>>>> feature\n' > conflicted.txt
git add conflicted.txt
run block 'staged conflict markers' 'git commit -m "x"'

# Prefix settings and quoted non-ASCII paths must not hide staged markers.
# Each case stages only its own file: a leftover conflict would hide a miss.
git read-tree --empty
git config diff.noprefix true
git add conflicted.txt
run block 'conflict marker with diff.noprefix enabled' 'git commit -m x'
git config --unset diff.noprefix
git read-tree --empty
printf '<<<<<<< HEAD\n' > '天気.txt'
git add '天気.txt'
run block 'conflict marker in a non-ASCII path' 'git commit -m x'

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
  exit 0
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

# Shared shell lexer regressions.
run block 'continued -a option' $'git commit -m x \\\n  -a'
run block 'commit all after command substitution heredoc' $'git commit -am "$(cat <<\'EOF\'\nx\nEOF\n)"'
run block 'commit all before trailing comment' "git commit -a -m x # don't"
run pass 'commit message contains -a-looking words' 'git commit -m "fix" # update other.md now'
run pass 'attached -u value does not become -a' 'git commit -m x -uall'
run pass 'attached -S value does not become -a' 'git commit -m x -Skeyid'
run pass 'commit message substitution heredoc content' $'git commit -m "$(cat <<\'EOF\'\nit\'\'s "quoted" -a other.md\nEOF\n)"'
run pass 'commit output redirection pipeline' 'git commit -m x 2>&1 | tail -3'

exit "$fail"
