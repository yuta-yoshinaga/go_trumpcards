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

run block 'unquoted substitution in -C' 'git -C $(pwd) restore README.md'
run block 'backticks in -C' 'git -C `pwd` restore README.md'
run block 'substitution in heredoc' $'cat <<EOF\n$(git restore README.md)\nEOF'
run pass 'clean file with substitution in -C' 'git -C $(pwd) restore clean.txt'
run pass 'quoted heredoc substitution' $'cat <<\'EOF\'\n$(git restore README.md)\nEOF'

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
run block 'git -C dot with unclosed quote'   'git -C . restore "x'
run block 'equals-form option with unclosed quote' 'git --git-dir=/tmp/repo restore "x'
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

# --- commands that start the restore for the shell -------------------------
run block 'inside bash -c'               "bash -c 'git restore README.md'"
run block 'inside bash -lc after cd'     "bash -lc 'cd . && git checkout -- README.md'"
run block 'inside sh -c behind sudo'     "sudo sh -c 'git restore README.md'"
run block 'bash -c with an option first' "bash -e -c 'git restore README.md'"
run block 'nested bash -c'               "bash -c \"sh -c 'git restore README.md'\""
run block 'inside eval'                  "eval 'git restore README.md'"
run block 'inside eval without quotes'   'eval git restore README.md'
run block 'quoted command substitution'  'echo "$(git restore README.md)"'
run block 'sudo with an option'          'sudo -u me git restore README.md'
run block 'env with an option'           'env -i A=b git restore README.md'
run block 'nice with an option'          'nice -n 5 git restore README.md'
run block 'xargs'                        'xargs git checkout -- README.md'
run block 'find -exec'                   'find . -name README.md -exec git restore README.md \;'
run block 'after a bash -c that changes directory' "bash -c 'cd sub'; git restore README.md"
run block 'unparseable text in bash -c'  "bash -c 'git restore \"README.md'"
run block 'cd behind a prefix'           'time cd sub && git restore ../README.md'
run pass  'clean file inside bash -c'    "bash -c 'git restore clean.txt'"
run pass  'unstage inside bash -c'       "bash -c 'git restore --staged README.md'"
run pass  'harmless bash -c'             "bash -c 'git status && git diff README.md'"
run pass  'script with a -c option'      'bash build.sh -c README.md'
run pass  'message about bash -c'        "git commit -m \"docs: bash -c 'git restore README.md'\""
run pass  'find that only names the file' 'find . -name README.md'
run pass  'sudo without git'             'sudo -u me ls README.md'
run block 'second -exec of find'          'find . -exec echo {} \; -exec git restore README.md \;'
run block 'find -execdir with a plus'     'find . -execdir git restore README.md +'
run block 'xargs with options'            'xargs -n 1 -I{} git checkout -- README.md'
run block 'xargs after a pipe'            'echo x | xargs -r git restore README.md'
run block 'bash -c inside find'           "find . -exec sh -c 'git restore README.md' \;"
run pass  'find that prints a restore'    'find . -exec echo git restore README.md \;'
run pass  'xargs without git'             'ls | xargs rm -f README.md'

# A redirection may follow any word without a space.
for command in 'git restore README.md' 'git checkout -- README.md' 'git -C . checkout HEAD README.md' 'sudo -u me git restore README.md'; do
  read -ra words <<< "$command"
  for ((at = 0; at < ${#words[@]}; at++)); do
    for redirection in '>/dev/null' '>>log' '<README.md' '&>/dev/null' '>log 2>&1'; do
      shape=("${words[@]}"); shape[at]+=$redirection
      run block 'redirect without a space' "${shape[*]}"
    done
  done
done

# Shapes that a review of the shared lexer found.
run block 'redirect attached to the path'    'git restore README.md>/dev/null'
run block 'redirect attached to the word before' 'git restore README.md>log 2>&1'
run block 'bash -c'                          "bash -c 'git restore README.md'"
run block 'sh -c with checkout'              "sh -c 'git checkout -- README.md'"
run block 'bash with several flags'          "bash -euo pipefail -c 'git restore README.md'"
run block 'bash -c inside bash -c'           "bash -c \"bash -c 'git restore README.md'\""
run block 'eval'                             "eval 'git restore README.md'"
run block 'quoted command substitution'      'out="$(git restore README.md 2>&1)"'
run block 'quotes inside a substitution'     'out="$(git -C "." restore README.md)"'
run block 'quoted backticks'                 'out="`git restore README.md`"'
run block 'plain backticks'                  'echo `git restore README.md`'
run block 'sudo with an option'              'sudo -u me git restore README.md'
run block 'env with an option'               'env -i A=1 git restore README.md'
run block 'nice'                             'nice -n 5 git restore README.md'
run block 'parentheses that close together'  '(cd docs && echo $(ls)); git restore README.md'
run block 'source that holds an S'           'git restore -sSTABLE README.md'
run block 'repeated -C'                      'git -C docs -C .. restore README.md'
run block 'long force flag'                  'git checkout --force HEAD'
run block 'substitution before a cd'         'x="$(git restore README.md)"; cd docs'
run pass  'single quotes do not substitute'  "echo 'see \$(git restore README.md)'"
run pass  'staged with a source'             'git restore -S -s HEAD README.md'
run pass  'looking for a command'            'command -v git restore README.md'
run pass  'shell script file'                'bash restore.sh git restore README.md'
run pass  'message from a heredoc'           $'git commit -m "$(cat <<\'EOF\'\ngit restore README.md\nEOF\n)"'
run pass  'heredoc with an escaped marker'   $'cat <<\\EOF > n.md\ngit restore README.md\nEOF'
run pass  'heredoc with tabs'                $'cat <<-EOF\n\tgit restore README.md\n\tEOF'
run block 'after a heredoc with tabs'        $'cat <<-EOF\n\tx\n\tEOF\ngit restore README.md'
run pass  'path that is a redirect target'   'git restore clean.txt > README.md'

# Shapes that a second review found.
run block 'back through a variable'          'cd docs && ls && cd "$OLDPWD" && git restore README.md'
run block 'back with cd -'                   'cd docs && cd - && git restore README.md'
HOME="$TMP/docs" run block 'cd - does not go home' 'cd docs && cd - && git restore README.md'
run pass  'echo before a shell without a pipe' "echo 'git restore README.md'; sh"
run pass  'escaped quote in a substitution'  'echo "$(grep "\"" clean.txt)" # git restore README.md'
run block 'trap'                             "trap 'git checkout -- README.md' EXIT; ls"
run block 'heredoc for a shell'              $'bash <<\'EOF\'\ngit restore README.md\nEOF'
run block 'heredoc piped to a shell'         $'cat <<\'EOF\' | bash -e\ngit restore README.md\nEOF'
run block 'echo piped to a shell'            "echo 'git restore README.md' | bash"
run block 'escaped substitution in bash -c'  'bash -c "out=\"\$(git restore README.md)\""'
run block 'find -exec'                       'find . -name x -exec git restore README.md \;'
run block 'xargs'                            'ls | xargs -n 1 git restore README.md'
run block 'flock'                            'flock -w 5 /tmp/lock git restore README.md'
run block 'ionice'                           'ionice -c 3 git restore README.md'
run block 'su -c'                            "su -c 'git restore README.md'"
run block 'quoted angle brackets before &'   'echo "<b>" & git restore README.md'
run block 'shift with a line like its value' $'echo $((1<<2))\ngit restore README.md\n2'
HOME="$TMP" run block 'home directory in -C' 'git -C ~/docs restore nested.txt'
printf 'mine\n' > untracked.txt
run block 'untracked file from another commit' 'git restore --source=HEAD untracked.txt'
run block 'untracked file with checkout'     'git checkout HEAD -- untracked.txt'
run block 'untracked file after a commit'    'git checkout HEAD untracked.txt'
run pass  'untracked file without a source'  'git restore untracked.txt'
rm untracked.txt
run pass  'heredoc for a script file'        $'bash check.sh <<\'EOF\'\ngit restore README.md\nEOF'
run pass  'echo piped to another command'    "echo 'git restore README.md' | cat"
run pass  'quoted separator'                 "grep ';' git restore README.md"
run pass  'trap without a command'           'trap - EXIT; git restore clean.txt'
run pass  'here-string is no path'           'git restore clean.txt <<< README.md'
run pass  'append of all output is no path'  'git restore clean.txt &>> README.md'
run pass  'new branch with joined flags'     'git checkout -qb README.md HEAD'
run block 'after a long text'                "echo '$(head -c 200000 /dev/zero | tr '\0' x)'; git restore README.md"

# Commands aimed at another repository must be denied without running its
# fsmonitor or clean filter, even though those hooks run during ordinary status.
OTHER="$TMP/other-repo"
mkdir -p "$OTHER"
git -C "$OTHER" init -q
git -C "$OTHER" config user.email t@example.com
git -C "$OTHER" config user.name test
mkdir -p "$OTHER/sub/deep"
printf 'initial\n' > "$OTHER/f.txt"
printf 'initial home\n' > "$OTHER/sub/home-only.txt"
printf 'initial deep\n' > "$OTHER/sub/deep/deep-only.txt"
git -C "$OTHER" add -A
git -C "$OTHER" commit -qm init
cat > "$OTHER/fsmonitor.sh" <<EOF
#!/bin/sh
: > '$TMP/fsmonitor-mark'
EOF
cat > "$OTHER/clean.sh" <<EOF
#!/bin/sh
: > '$TMP/clean-mark'
cat
EOF
chmod +x "$OTHER/fsmonitor.sh" "$OTHER/clean.sh"
git -C "$OTHER" config core.fsmonitor "$OTHER/fsmonitor.sh"
git -C "$OTHER" config filter.mark.clean "$OTHER/clean.sh"
printf '*.txt filter=mark\n' > "$OTHER/.gitattributes"
git -C "$OTHER" add .gitattributes
git -C "$OTHER" commit -qm filters
printf 'changed\n' > "$OTHER/f.txt"

# Prove both configured programs really run under an unguarded status first.
git -C "$OTHER" status --porcelain --untracked-files=no -- f.txt >/dev/null
if [ ! -e "$TMP/fsmonitor-mark" ] || [ ! -e "$TMP/clean-mark" ]; then
  echo '  FAIL  fixture: plain git status did not run both configured programs'
  fail=1
fi
rm -f "$TMP/fsmonitor-mark" "$TMP/clean-mark"
run block 'restore through git -C into another repo' "git -C '$OTHER' restore f.txt"
run block 'restore after cd into another repo' "cd '$OTHER' && git restore f.txt"
# Started outside any repository, every repository is a foreign one.
OUTSIDE=$(mktemp -d)
cd "$OUTSIDE" || exit 1
run block 'restore into a repo from outside any repo' "git -C '$OTHER' restore f.txt"
cd "$TMP" || exit 1
rmdir "$OUTSIDE"
# Nothing in the working tree is at stake here, so another repository is fine.
run pass 'checkout a commit in another repo' "git -C '$OTHER' checkout HEAD"
git -C "$OTHER" update-ref refs/remotes/origin/feature HEAD
run pass 'switch to a remote branch in another repo' "git -C '$OTHER' checkout feature"
run pass 'unstage in another repo' "git -C '$OTHER' restore --staged f.txt"
# A branch that so far exists only on the remote is switched to, not restored.
git -C "$OTHER" update-ref refs/remotes/origin/topic HEAD
git -C "$OTHER" update-ref refs/remotes/origin/f.txt HEAD
run pass 'switch to a remote branch in another repo' "git -C '$OTHER' checkout topic"
run pass 'switch to a remote branch after cd' "cd '$OTHER' && git checkout -q topic"
run block 'file with the name of a remote branch' "git -C '$OTHER' checkout f.txt"
run block 'glob that also matches remote branches' "git -C '$OTHER' checkout '*'"
run block 'remote branch name after the separator' "git -C '$OTHER' checkout -- topic"
run block 'remote branch name followed by a path' "git -C '$OTHER' checkout topic f.txt"
if [ -e "$TMP/fsmonitor-mark" ] || [ -e "$TMP/clean-mark" ]; then
  echo '  FAIL  another-repo guard ran configured Git programs'
  fail=1
fi

# The same-repository status probes must also disable fsmonitor.
cat > "$TMP/same-fsmonitor.sh" <<EOF
#!/bin/sh
: > '$TMP/same-fsmonitor-mark'
EOF
chmod +x "$TMP/same-fsmonitor.sh"
git config core.fsmonitor "$TMP/same-fsmonitor.sh"
run block 'same-repo dirty restore with fsmonitor configured' 'git restore dirty.txt'
if [ -e "$TMP/same-fsmonitor-mark" ]; then
  echo '  FAIL  same-repo guard ran configured fsmonitor'
  fail=1
fi
git config --unset core.fsmonitor

# HOME expansion is evaluated lexically, without changing this test process cwd.
mkdir -p "$TMP/home/sub/deep"
printf 'home dirty\n' > "$TMP/home/sub/home-only.txt"
printf 'deep dirty\n' > "$TMP/home/sub/deep/deep-only.txt"
git add home/sub/home-only.txt home/sub/deep/deep-only.txt
git -c user.email=t@example.com -c user.name=test commit -qm 'add home paths'
printf 'home changed\n' > "$TMP/home/sub/home-only.txt"
printf 'deep changed\n' > "$TMP/home/sub/deep/deep-only.txt"
HOME="$TMP/home/sub" run block 'cd ~ resolves HOME before restore' 'cd ~ && git restore home-only.txt'
HOME="$TMP/home/sub" run block 'bare cd resolves HOME before restore' 'cd && git restore home-only.txt'
HOME="$TMP/home/sub" run block 'cd ~/deep resolves HOME before restore' 'cd ~/deep && git restore deep-only.txt'

# Linked worktrees share a common git directory and follow ordinary dirty checks.
WORKTREE="$TMP/linked-worktree"
git worktree add -q -b linked-test "$WORKTREE" HEAD
printf 'worktree dirty\n' > "$WORKTREE/clean.txt"
run block 'dirty linked worktree restore' "git -C '$WORKTREE' restore clean.txt"
git -C "$WORKTREE" restore clean.txt
run pass 'clean linked worktree restore' "git -C '$WORKTREE' restore clean.txt"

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
run_no_python_long() {
  local expect=$1 desc=$2 cmd=$3 out blocked=pass
  out=$(printf '%s' "$cmd" | "$MINBIN/jq" -Rs '{tool_input:{command:.}}' | PATH="$MINBIN" "$MINBIN/bash" "$HOOK")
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
run_no_python block 'pythonless git -C dot restore with unclosed quote is denied' 'git -C . restore "x'
run_no_python block 'pythonless git global options are denied' 'git -c core.fsmonitor=false --no-pager restore "x'
run_no_python block 'pythonless equals-form git global options are denied' 'git --git-dir=/tmp/repo restore "x'
run_no_python pass 'pythonless git status passes' 'git status'
run_no_python pass 'pythonless ls passes' 'ls'
long_line=$(head -c 300000 /dev/zero | tr '\0' x)
run_no_python_long block 'pythonless long command with checkout is denied' $'git checkout -- a\n'"$long_line"
run_no_python_long pass 'pythonless long harmless command passes' "$long_line"

if [ "$fail" -ne 0 ]; then
  echo 'git-restore-guard: FAILED'
  exit 1
fi
echo 'git-restore-guard: all cases passed'
