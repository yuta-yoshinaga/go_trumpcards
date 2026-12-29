#!/usr/bin/env bash
# Self-test for commit-sanity.sh, run against a throwaway repo in a temp dir.
#
# Every case comes in a pair: one input that must be blocked and one that must
# not. A guard tested only on the failing input passes just as happily when it
# blocks everything, which would get it switched off within a day.
set -uo pipefail

# Keep jq available in minimal-path acceptance runs.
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
run block 'redirection attached to commit is denied' 'git commit>/dev/null -am x'
run block 'commit inside bash -c is denied' "bash -c 'git commit -am x'"
run block 'commit after timeout is denied' 'timeout 60 git commit -a -m x'
run block 'commit in command substitution is denied' 'out="$(git commit -am x 2>&1)"'
run pass 'commit message only inside bash -c is allowed' "bash -c 'git commit -m x'"
run pass 'commit text in echo is allowed' "echo 'git commit -am x'"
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
# Something stays staged here, so only the bypass check can deny these.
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

# Every command segment is checked for implicit-index and path-limited commits.
run block 'commit after git add is denied' 'git add x && git commit -a -m m'
run block 'commit after cd is denied' 'cd sub && git commit -a -m m'
run block 'commit after git -C is denied' 'git -C sub commit -a -m m'
run block 'commit after git -c is denied' 'git -c user.name=x commit -am m'
run block 'commit inside a conditional is denied' 'if true; then git commit -am m; fi'
run block 'commit after semicolon is denied' 'git status; git commit --all -m m'
run block 'git global option with value before commit is denied' 'git -C sub commit -a -m m'
run pass 'non-leading safe commit only gets bypass checks' 'git status; git commit -m x'
run pass 'quoted commit text is not a command' 'git commit -m "x" && echo "git commit -a"'
run pass 'quoted commit text in message is not a command' 'git commit -m "use git commit -a"'
run block 'tracked path as detached sign value is denied' 'git commit -S README.md -m m'
run block 'tracked path after -u is denied' 'git commit -u README.md -m m'
run pass 'bare sign option consumes no following message option' 'git commit -S -m m'
run pass 'attached -uno is safe' 'git commit -uno'
mkdir -p sub
printf 'tracked in sub\n' > sub/tracked.txt
git add sub/tracked.txt
run block 'tracked path lookup honors git -C' 'git -C sub commit -m m tracked.txt'
run block 'tracked path lookup honors cd' 'cd sub && git commit -m m tracked.txt'
run pass 'cd inside a subshell does not leak out' '(cd sub && ls); git commit -m x tracked.txt'
run block 'path after a subshell is looked up at the top' '(cd sub && ls); git commit -m x README.md'
run pass 'attached message with a and u is allowed' 'git commit -m"fix usage"'
run pass 'attached message with p and S is allowed' 'git commit -m"apply Setup"'
run pass 'attached amend message is allowed' 'git commit --amend -m"improve startup" && git push'
run block 'all flag before an attached message is denied' 'git commit -am"fix usage"'
run block 'all flag before a sign flag is denied' 'git commit -aS -m x'

# The guard runs before the command is approved, so it must never replay
# options that make git execute something.
marker="$PWD/executed-by-hook"
printf '#!/bin/sh\ntouch "%s"\n' "$marker" > evil.sh
chmod +x evil.sh
run block 'injected config still denies a tracked path' "git -c core.fsmonitor=$PWD/evil.sh commit -m x README.md"
run block 'location options still find a tracked path' 'git --git-dir=.git --work-tree . commit -m x README.md'
git config core.fsmonitor "$PWD/evil.sh"
run block 'repository fsmonitor is not run by the lookup' 'git -C . commit -m x README.md'
git config --unset core.fsmonitor
if [ -e "$marker" ]; then
  printf '  FAIL  the guard executed a command taken from its input\n'
  fail=1
else
  printf '  ok    the guard executes nothing from its input\n'
fi
rm -f evil.sh "$marker"

# The staging rule belongs to this repository, not to unrelated ones.
other="$(mktemp -d)"
git -C "$other" init -q
printf 'x\n' > "$other/o.txt"
git -C "$other" add o.txt
fsmonitor_marker="$other/fsmonitor-ran"
cat > "$other/fsmonitor.sh" <<EOF
#!/bin/sh
touch "$fsmonitor_marker"
printf '0\n'
EOF
chmod +x "$other/fsmonitor.sh"
git -C "$other" config core.fsmonitor "$other/fsmonitor.sh"
for command in "git -C $other commit -m x" "cd $other && git commit -m x" "git -C $other commit -m x o.txt"; do
  out=$(printf '{"tool_input":{"command":%s}}' "$(printf '%s' "$command" | jq -Rs .)" | bash "$HOOK")
  if ! printf '%s' "$out" | jq -e . >/dev/null; then
    printf '  FAIL  guard returned invalid JSON for unrelated fsmonitor case: %s\n' "$command"
    fail=1
  elif [ -e "$fsmonitor_marker" ]; then
    printf '  FAIL  guard ran unrelated repository core.fsmonitor for: %s\n' "$command"
    fail=1
    rm -f "$fsmonitor_marker"
  else
    printf '  ok    guard did not run unrelated repository core.fsmonitor (%s)\n' "$command"
  fi
done
git -C "$other" status >/dev/null 2>&1 || true
if [ ! -e "$fsmonitor_marker" ]; then
  printf '  FAIL  direct status did not run unrelated repository core.fsmonitor\n'
  fail=1
else
  printf '  ok    direct status ran unrelated repository core.fsmonitor\n'
fi
git -C "$other" config --unset core.fsmonitor
run pass 'git -C into an unrelated repository' "git -C $other commit -am x"
run pass 'cd into an unrelated repository' "cd $other && git commit -am x"
run pass 'path commit in an unrelated repository' "cd $other && git commit -m x o.txt"
run block 'commit here after one in an unrelated repository' "git -C $other commit -am x; git commit -am x"
rm -rf "$other"

# --- empty index ---------------------------------------------------------
git read-tree --empty
run block 'commit with nothing staged' 'git commit -m "x"'
run block 'dry-run as message value' 'git commit -a -m --dry-run'
run block 'help as message value' 'git commit -a -m -h'
run block 'help after separator' 'git commit -am x -- --help'
run block 'amend as message value' 'git commit -m --amend'
run pass 'dry run before all' 'git commit --dry-run -a'
run pass 'add inside substitution may stage' 'f=$(git add x) && git commit -m x'
run pass 'add inside a safe command may stage' 'echo "$(git add x)" && git commit -m x'
run block 'safe substitution with empty index' $'git commit -m "$(cat <<\x27EOF\x27\nx\nEOF\n)"'
out=$(jq -nc '{tool_input:{command:"git commit -m x"}}' | bash "$HOOK")
if [[ "$out" != *'--allow-empty'* || "$out" != *'git status'* ]]; then echo 'FAIL empty reason'; fail=1; fi
run block 'unparseable commit with nothing staged' "git commit -m 'x"
run pass  'commit in another repository ignores this index' 'git -C /elsewhere commit -m x'
nopy="$(mktemp -d)"
for tool in bash git jq cat awk dirname grep; do ln -s "$(command -v "$tool")" "$nopy/$tool"; done
saved_path=$PATH; PATH=$nopy
run block 'index checks do not depend on python3' 'git commit -m "x"'
PATH=$saved_path; rm -rf "$nopy"
mkdir -p sub
run block 'status before empty commit' 'git status; git commit -m x'
run block 'cd before empty commit' 'cd sub && git commit -m x'
run block 'substitution inside a leading empty commit' 'git commit -m "$(date)"'
run block 'config before empty commit' 'git -c user.name=x commit -m x'
run block 'directory option before empty commit' 'git -C sub commit -m x'
run pass 'add before commit may stage' 'git add x && git commit -m x'
run pass 'script before commit may stage' './stage.sh && git commit -m x'
run pass 'dry run' 'git commit --dry-run'
run pass 'help' 'git commit --help'
run pass 'short help' 'git commit -h'
run block 'interactive commit' 'git commit --interactive -m x'
otherhome=$(mktemp -d)
git -C "$otherhome" init -q unrelated
saved_home=$HOME; HOME=$otherhome; export HOME
run pass 'tilde resolves to unrelated repository' 'git -C ~/unrelated commit -am x'
HOME=$saved_home; export HOME
rm -rf "$otherhome"
# A linked worktree has a separate index.
git worktree add -q --orphan "$TMP-wt"
printf 'staged here\n' > here.txt
git add here.txt
run block 'empty linked worktree index' "git -C $TMP-wt commit -m x"
odd_wt="$TMP"$'-work tree\nwith newline'
git worktree add -q --orphan -b odd-worktree "$odd_wt"
run block 'empty worktree with whitespace in its path' "git -C '$odd_wt' commit -m x"
git worktree remove -f "$odd_wt"
git read-tree --empty
printf 'staged there\n' > "$TMP-wt/there.txt"
git -C "$TMP-wt" add there.txt
run pass 'nonempty linked worktree index' "git -C $TMP-wt commit -m x"
# --git-dir and --work-tree select an index too, wherever git runs.
elsewhere=$(mktemp -d)
run block 'empty index named by --git-dir' "git --git-dir=$TMP/.git --work-tree=$TMP commit -m x"
run block 'empty index named by --git-dir from another folder' "git -C $elsewhere --git-dir $TMP/.git --work-tree $TMP commit -m x"
run block 'empty index with only --work-tree' "git --work-tree=$TMP commit -m x"
run pass 'nonempty index named by --git-dir' "git --git-dir=$(git -C "$TMP-wt" rev-parse --absolute-git-dir) --work-tree=$TMP-wt commit -m x"
git -C "$elsewhere" init -q
run pass 'empty index of an unrelated --git-dir' "git --git-dir=$elsewhere/.git --work-tree=$elsewhere commit -m x"
rm -rf "$elsewhere"
git worktree remove -f "$TMP-wt"
git read-tree --empty
# Broken and incomplete parser copies must fail closed only for relevant input.
saved_hook=$HOOK
mkdir -p "$TMP/copy/lib"
cp "$HOOK" "$TMP/copy/commit-sanity.sh"
HOOK="$TMP/copy/commit-sanity.sh"
printf 'raise RuntimeError("broken")\n' > "$TMP/copy/lib/shell_segments.py"
run block 'broken parser denies commit' 'git commit -m x'
out=$(jq -nc '{tool_input:{command:"git commit -m x"}}' | bash "$HOOK")
if [[ "$out" != *'lib/shell_segments.py'* || "$out" != *'restore'* ]]; then echo 'FAIL parser error reason'; fail=1; fi
run pass 'broken parser allows unrelated command' 'ls'
printf 'x = 1\n' > "$TMP/copy/lib/shell_segments.py"
run block 'missing commands denies commit' 'git commit -m x'
run pass 'missing commands allows unrelated command' 'ls'
HOOK=$saved_hook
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
run block 'staged conflict after status' 'git status; git commit -m x'
run block 'staged conflict named by --git-dir' "git --git-dir=$TMP/.git --work-tree=$TMP commit -m x"

# Prefix settings and quoted non-ASCII paths must not hide staged markers.
# Each case stages only its own file: a leftover conflict would hide a miss.
git read-tree --empty
git config diff.noprefix true
git add conflicted.txt
run block 'conflict marker with diff.noprefix enabled' 'git commit -m x'
git config --unset diff.noprefix
git read-tree --empty
printf '<<<<<<< HEAD\n' > '天気.txt'
printf '>>>>>>> branch\n' > 'other conflict.txt'
git add '天気.txt' 'other conflict.txt'
run block 'conflict marker in a non-ASCII path' 'git commit -m x'
out=$(jq -nc '{tool_input:{command:"git commit -m x"}}' | bash "$HOOK")
if [[ "$out" != *'天気.txt'* || "$out" != *'other conflict.txt'* ]]; then echo 'FAIL conflict filename'; fail=1; fi

# Shared shell lexer regressions.
git read-tree --empty
git add clean.txt
run block 'continued -a option' $'git commit -m x \\\n  -a'
run block 'commit all after command substitution heredoc' $'git commit -am "$(cat <<\'EOF\'\nx\nEOF\n)"'
run block 'commit all before trailing comment' "git commit -a -m x # don't"
run pass 'commit message contains -a-looking words' 'git commit -m "fix" # update other.md now'
run pass 'attached -u value does not become -a' 'git commit -m x -uall'
run pass 'attached -S value does not become -a' 'git commit -m x -Skeyid'
run pass 'commit message substitution heredoc content' $'git commit -m "$(cat <<\'EOF\'\nit\'\'s "quoted" -a other.md\nEOF\n)"'
run pass 'commit output redirection pipeline' 'git commit -m x 2>&1 | tail -3'

exit "$fail"
