#!/usr/bin/env bash
# PreToolUse(Bash) gate: refuse a `git commit` that would record nonsense.
# Inspect every shell command for bypassing commit options; commands inside
# bash -c, eval, and $(...) are intentionally not inspected, and commits in
# unrelated repositories are left alone.
#
# Two failure modes this catches, both of which have reached a branch before:
#
#   1. Conflict markers in staged content. `<<<<<<< HEAD` fails neither tsc nor
#      vitest -- tsc keeps going and vitest never loads the affected module, so
#      both stay green. The only gate that fails is the E2E production build,
#      minutes into CI.
#   2. A commit that stages nothing. `git commit` on an empty index (or after a
#      `git add` that silently matched no paths) produces a commit whose
#      `git show --stat` is zero lines, which then gets pushed and reported as
#      shipped work.
#
# Only `<<<<<<<` and `>>>>>>>` are matched, never `=======`: a row of equals signs
# is a legitimate Markdown heading underline and this repo has many. Both markers
# matched here must be followed by whitespace (git writes `<<<<<<< HEAD`), so a
# line of angle brackets in prose or a shell heredoc does not trip it either.
#
# Reads the hook payload on stdin, writes a hook decision object on stdout.
#
# Decision shape: this guard denies ONE tool call, so it emits
# hookSpecificOutput.permissionDecision = "deny". It must never emit
# {"continue": false}, which is the kill switch: that ends the whole turn, and
# its stopReason is documented as "Not shown to Claude" -- so the agent is
# stopped without ever learning why, and the Stop hook does not run either.
# Every guard in this repo used the kill switch until 2026-08-16; that is what
# was behind the recurring "a hook block ended my turn" failures.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 1

payload=$(cat)
cmd=$(printf '%s' "$payload" | jq -r '.tool_input.command // ""')

# Index-based checks are bypassed by commit options that add files implicitly,
# and by path-limited commits. Inspect every parsed command segment.
unsafe_commit_args=0
if command -v python3 >/dev/null 2>&1; then
  parsed=$(python3 -I -B - "$cmd" "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/shell_segments.py" <<'PY'
import importlib.util, os, subprocess, sys

command = sys.argv[1]
spec = importlib.util.spec_from_file_location('shell_segments', sys.argv[2])
module = importlib.util.module_from_spec(spec)
try:
    spec.loader.exec_module(module)
    tokens = module.tokens(command)
except Exception: sys.exit(0)

global_values = {'-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path'}
# Only these are passed on to git below. This guard runs before the command is
# approved, and options such as -c core.fsmonitor=... make git run a program.
location_options = {'-C', '--git-dir', '--work-tree'}
value_options = {'-m', '-F', '-C', '-c', '-t', '--message', '--file', '--author',
                 '--date', '--reuse-message', '--reedit-message', '--template',
                 '--fixup', '--squash', '--trailer', '--cleanup'}
unsafe = False
prefixes = {'if', 'then', 'else', 'elif', 'while', 'until', 'do', '{', '!', 'time', 'command', 'exec', 'env', 'sudo', 'nohup'}
cwd = os.getcwd()

def repository(directory, options=()):
    # Worktrees share a common directory, so they count as the same repository.
    try:
        result = subprocess.run(['git', *options, 'rev-parse', '--git-common-dir'], cwd=directory,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        if result.returncode != 0: return None
        # The answer is relative to the directory git ran in, after any -C.
        base = directory
        for option, value in zip(options, options[1:]):
            if option == '-C': base = os.path.join(base, value)
        return os.path.realpath(os.path.join(base, result.stdout.strip()))
    except OSError: return None

here = repository(cwd)
commands, current = [], []
for token in tokens + [';']:
    if token and all(c in ';|&()\n' for c in token):
        if current: commands.append(current); current = []
        commands.extend(c for c in token if c in '()')
    else: current.append(token)
cwd_stack = []
for words in commands:
    # A cd inside a subshell ends with it.
    if words == '(': cwd_stack.append(cwd); continue
    if words == ')':
        if cwd_stack: cwd = cwd_stack.pop()
        continue
    i = 0
    while i < len(words) and (words[i] in prefixes or '=' in words[i] and not words[i].startswith('-')): i += 1
    if i < len(words) and words[i] == 'cd' and i + 1 < len(words):
        candidate = os.path.abspath(os.path.join(cwd, words[i + 1]))
        if os.path.isdir(candidate): cwd = candidate
        continue
    if i >= len(words) or words[i] != 'git': continue
    i += 1
    git_options = []
    while i < len(words) and words[i].startswith('-'):
        arg = words[i]
        if arg in global_values:
            if i + 1 >= len(words): break
            if arg in location_options: git_options.extend((arg, words[i + 1]))
            i += 2
        else:
            if arg.startswith(('--git-dir=', '--work-tree=')): git_options.append(arg)
            i += 1
    if i >= len(words) or words[i] != 'commit': continue
    target = repository(cwd, git_options)
    if target and here and target != here: continue
    args, paths = words[i + 1:], []
    after_separator = False
    i = 0
    while i < len(args):
        arg = args[i]
        if after_separator:
            unsafe = True; i += 1; continue
        if arg == '--': after_separator = True; i += 1; continue
        if arg in value_options: i += 2; continue
        if any(arg.startswith(opt + '=') for opt in value_options if opt.startswith('--')):
            i += 1; continue
        if arg.startswith('-') and arg != '-':
            if arg.startswith('--'):
                if arg in ('--all', '--include', '--only', '--patch'): unsafe = True
            else:
                flags = arg[1:]
                # The first value-taking flag consumes the rest of its token, so
                # only the letters before it are flags. -u and -S never take the
                # next argument as their value.
                position = next((n for n, flag in enumerate(flags) if flag in 'mFCctuS'), len(flags))
                if any(flag in flags[:position] for flag in 'aip'): unsafe = True
                if position == len(flags) - 1 and flags[position] not in 'uS': i += 1
            i += 1; continue
        paths.append(arg); i += 1
    if target is None: continue
    for path in paths:
        result = subprocess.run(['git', *git_options, '-c', 'core.fsmonitor=false', 'ls-files', '--error-unmatch', '--', path],
                                cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if result.returncode == 0: unsafe = True
if unsafe: print('deny')
PY
)
  [ "$parsed" = deny ] && unsafe_commit_args=1
fi

if [ "$unsafe_commit_args" -eq 1 ]; then
  jq -nc '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"Blocked: this commit option or path bypasses staged-index checks. Add the target with git add, then run git commit by itself."}}'
  exit 0
fi

# The checks below read this repository's index, so they apply only to a plain
# leading `git commit`. Decide this without python3 so they never depend on it.
case "$cmd" in
  git\ commit*) ;;
  *) echo '{}'; exit 0 ;;
esac

# `--amend` legitimately stages nothing when only the message is being rewritten,
# and `--allow-empty` is an explicit request for the thing this guard blocks.
allows_empty=0
case "$cmd" in
  *--amend*|*--allow-empty*) allows_empty=1 ;;
esac

if [ -z "$(git diff --cached --name-only)" ] && [ "$allows_empty" -eq 0 ]; then
  jq -nc '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: ("Blocked: nothing is staged, so this commit would record zero changes. " +
                 "Check `git status` -- a `git add` that matched no paths is silent. " +
                 "Pass --allow-empty if an empty commit really is what you want.")
    }
  }'
  exit 0
fi

# Walk the staged diff, tracking the current +++ header so a hit can be named.
conflicted=$(git -c core.quotePath=false -c diff.noprefix=false -c diff.mnemonicPrefix=false diff --cached --no-ext-diff --no-color --src-prefix=a/ --dst-prefix=b/ -U0 | awk '
  /^\+\+\+ b\// { file = substr($0, 7); next }
  /^\+(<<<<<<<|>>>>>>>)[ \t]/ { if (!(file in seen)) { seen[file] = 1; print file } }
')

if [ -n "$conflicted" ]; then
  jq -nc --arg files "$conflicted" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: ("Blocked: staged content contains merge conflict markers. Neither tsc nor " +
                 "vitest fails on these -- only the E2E production build does, minutes into CI. " +
                 "Resolve them in:\n" + $files)
    }
  }'
  exit 0
fi

# Check the indexed Go blobs, not working-tree files: Bash edits and delegated
# edits may bypass PostToolUse formatting, while unstaged edits must not affect
# what this commit records.
unformatted=''
unverifiable=''
go_files=$(git diff --cached --name-only -- '*.go')
if [ -n "$go_files" ] && ! command -v goimports >/dev/null 2>&1; then
  jq -nc '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"Blocked: staged Go files cannot be checked because goimports is not installed. Install it with `go install golang.org/x/tools/cmd/goimports@latest`."}}'
  exit 0
fi
tmp=$(mktemp --suffix=.go)
while IFS= read -r -d '' file; do
  [ -n "$file" ] || continue
  if ! git show ":$file" >"$tmp"; then
    continue
  fi
  if diff=$(goimports -local github.com/yuta-yoshinaga/go_trumpcards -srcdir "$(dirname "$file")" -d "$tmp" 2>&1); then
    :
  else
    unverifiable+="${file}"$'\n'
    continue
  fi
  if [ -n "$diff" ]; then
    unformatted+="${file}"$'\n'
  fi
done < <(git diff --cached --name-only -z -- '*.go')
rm -f "$tmp"

if [ -n "$unformatted" ] || [ -n "$unverifiable" ]; then
  files=${unformatted}${unverifiable}
  jq -nc --arg files "${files%$'\n'}" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: ("Blocked: staged Go files are not formatted or could not be verified by goimports with the repository local prefix:\n" + $files)
    }
  }'
  exit 0
fi

echo '{}'
