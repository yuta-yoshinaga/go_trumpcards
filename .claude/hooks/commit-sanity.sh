#!/usr/bin/env bash
# Inspect commit options and staged content in this repository and its worktrees.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 1

payload=$(cat)
cmd=$(printf '%s' "$payload" | jq -r '.tool_input.command // ""')

# Print a denial and stop the hook if the index of the repository at $1 must not be
# committed. $2 is 1 when a commit with nothing staged is certainly a mistake.
check_index() {
  local dir=$1 check_empty=$2 conflicted
  if [ "$check_empty" = 1 ] && [ -z "$(git -C "$dir" -c core.fsmonitor=false diff --cached --name-only)" ]; then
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
  conflicted=$(git -C "$dir" -c core.fsmonitor=false -c core.quotePath=false -c diff.noprefix=false -c diff.mnemonicPrefix=false diff --cached --no-ext-diff --no-textconv --no-color --src-prefix=a/ --dst-prefix=b/ -U0 | awk '
    /^\+\+\+ b\// { file = substr($0, 7); next }
    /^\+(<<<<<<<|>>>>>>>)[ \t]/ { if (!(file in seen)) { seen[file] = 1; print file } }
  ')
  if [ -n "$conflicted" ]; then
    jq -nc --arg files "$conflicted" '{
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: ("Blocked: staged content contains merge conflict markers. Resolve them in:\n" + $files)
      }
    }'
    exit 0
  fi
}

# Index-based checks are bypassed by commit options that add files implicitly,
# and by path-limited commits. Inspect every parsed command segment.
unsafe_commit_args=0
if command -v python3 >/dev/null 2>&1; then
  parsed_file=$(mktemp)
  trap 'rm -f "$parsed_file"' EXIT
  python3 -I -B - "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/shell_segments.py" 3< <(printf '%s' "$cmd") > "$parsed_file" <<'PY'
import importlib.util, os, subprocess, sys

with open(3, encoding='utf-8', errors='replace') as text: command = text.read()
try:
    spec = importlib.util.spec_from_file_location('shell_segments', sys.argv[1])
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    commands = module.commands(command, os.getcwd())
except ValueError:
    print('fallback'); sys.exit(0)
except Exception:
    import re
    print('error' if re.search(r'\bgit\b', command) and re.search(r'\bcommit\b', command) else 'ignore')
    sys.exit(0)

try:
    global_values = {'-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path'}
    # Only these are passed on to git below. This guard runs before the command is
    # approved, and options such as -c core.fsmonitor=... make git run a program.
    location_options = {'-C', '--git-dir', '--work-tree'}
    value_options = {'-m', '-F', '-C', '-c', '-t', '--message', '--file', '--author',
                     '--date', '--reuse-message', '--reedit-message', '--template',
                     '--fixup', '--squash', '--trailer', '--cleanup'}
    unsafe = False

    def repository(directory, options=()):
        # Worktrees share a common directory, so they count as the same repository.
        try:
            result = subprocess.run(['git', '-c', 'core.fsmonitor=false', *options, 'rev-parse', '--git-common-dir'], cwd=directory,
                                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            if result.returncode != 0: return None
            # The answer is relative to the directory git ran in, after any -C.
            base = directory
            for option, value in zip(options, options[1:]):
                if option == '-C': base = os.path.join(base, value)
            return os.path.realpath(os.path.join(base, result.stdout.strip()))
        except OSError: return None

    here = repository(os.getcwd())
    checks = []
    prior_safe = True
    unordered = any(marker in command for marker in ('$(' , '`', '<('))
    # Commands taken not to stage anything. An unknown one, or a wrong guess here, only
    # affects the empty-commit check; options and conflict markers are always checked.
    safe_commands = {'cd', 'echo', 'printf', 'true', 'test', '[', 'ls', 'pwd', 'cat', 'sleep', 'export', 'set'}
    safe_git = {'status', 'diff', 'log', 'show', 'rev-parse', 'branch', 'fetch', 'config', 'remote', 'ls-files'}
    # Nothing runs before a leading commit except what is inside its own arguments.
    leading = command.startswith('git commit')
    all_safe = all(name in safe_commands if name != 'git' else module.git_call(args, cwd)[1] in safe_git | {'commit'} for name, args, cwd in commands)
    for name, args, cwd in commands:
        if name != 'git':
            if name not in safe_commands: prior_safe = False
            continue
        i = 0
        git_options = []
        while i < len(args) and args[i].startswith('-'):
            arg = args[i]
            if arg in global_values:
                if i + 1 >= len(args): break
                if arg in location_options: git_options.extend((arg, os.path.expanduser(args[i + 1]) if arg == '-C' else args[i + 1]))
                i += 2
            else:
                if arg.startswith(('--git-dir=', '--work-tree=')): git_options.append(arg)
                i += 1
        if i >= len(args) or args[i] != 'commit':
            if i >= len(args) or args[i] not in safe_git: prior_safe = False
            continue
        target = repository(cwd, git_options)
        if target and here and target != here: continue
        commit_args, paths = args[i + 1:], []
        skip_index = any(arg in ('--git-dir', '--work-tree') or arg.startswith(('--git-dir=', '--work-tree=')) for arg in args[:i])
        commit_cwd, _, _ = module.git_call(args, cwd)
        old_unsafe = unsafe
        skip_empty = False
        nonwriting = False
        after_separator = False
        i = 0
        while i < len(commit_args):
            arg = commit_args[i]
            if after_separator:
                unsafe = True; i += 1; continue
            if arg == '--': after_separator = True; i += 1; continue
            if arg in ('--help', '-h', '--dry-run'): nonwriting = True; i += 1; continue
            if arg in ('--amend', '--allow-empty'): skip_empty = True; i += 1; continue
            if arg in value_options: i += 2; continue
            if any(arg.startswith(opt + '=') for opt in value_options if opt.startswith('--')):
                i += 1; continue
            if arg.startswith('-') and arg != '-':
                if arg.startswith('--'):
                    if arg in ('--all', '--include', '--only', '--patch', '--interactive'): unsafe = True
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
        if nonwriting:
            unsafe = old_unsafe
            continue
        if target and not skip_index:
            checks.append((commit_cwd, (leading and not checks or (all_safe if unordered else prior_safe)) and not skip_empty))
        if target is None: continue
        for path in paths:
            result = subprocess.run(['git', '-c', 'core.fsmonitor=false', *git_options, 'ls-files', '--error-unmatch', '--', path],
                                    cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if result.returncode == 0: unsafe = True
    if unsafe:
        print('deny'); sys.exit(0)
    sys.stdout.buffer.write(b'checks\0')
    for directory, check_empty in checks:
        sys.stdout.buffer.write(os.fsencode(directory) + b'\0' + (b'1' if check_empty else b'0') + b'\0')
except ValueError:
    print('fallback')
except Exception:
    import re
    print('error' if re.search(r'\bgit\b', command) and re.search(r'\bcommit\b', command) else 'ignore')
PY
  IFS= read -r -d '' parsed < "$parsed_file" || parsed=$(cat "$parsed_file")
  case "$parsed" in
    deny) unsafe_commit_args=1 ;;
    error) jq -nc '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"Blocked: unable to inspect the commit command; lib/shell_segments.py could not be read. Please restore that file and try again."}}'; exit 0 ;;
    checks)
      exec 3< "$parsed_file"
      IFS= read -r -d '' _ <&3
      while IFS= read -r -d '' directory <&3 && IFS= read -r -d '' check_empty <&3; do
        check_index "$directory" "$check_empty"
      done
      echo '{}'; exit 0 ;;
    ignore) echo '{}'; exit 0 ;;
  esac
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

check_index "$PWD" "$((1 - allows_empty))"

echo '{}'
