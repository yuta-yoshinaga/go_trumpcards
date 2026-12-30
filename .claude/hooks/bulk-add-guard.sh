#!/usr/bin/env bash
# Reject broad staging commands while allowing explicit paths and dry runs.
set -uo pipefail
payload=$(cat)
cmd=$(printf '%s' "$payload" | jq -r '.tool_input.command // ""')
pattern='(^|[^[:alnum:]_-])git[[:space:]]+add[[:space:]]+([^;|&]*[[:space:]]+)?(-[[:alnum:]]*[Au][[:alnum:]]*|--all|--update|\.\./?|\./\*?|\.|:/\*?|\*|'"'"'\*'"'"')([[:space:];|&>]|$)'
if command -v python3 >/dev/null 2>&1; then
  result=$(python3 -I -B - "$(dirname "${BASH_SOURCE[0]}")/lib/shell_segments.py" 3< <(printf '%s' "$cmd") <<'PY'
import importlib.util, os, re, sys
with open(3, encoding='utf-8', errors='replace') as f:
    command = f.read()
try:
    spec = importlib.util.spec_from_file_location('shell_segments', sys.argv[1])
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    calls = module.commands(command, os.getcwd())
    for name, args, cwd in calls:
        if name != 'git': continue
        _, subcommand, args = module.git_call(args, cwd)
        if subcommand != 'add': continue
        options, everything, update, dry_run, broad, paths = True, False, False, False, False, 0
        for arg in args:
            if arg == '--' and options: options = False; continue
            if options and arg.startswith('-'):
                short = '' if arg.startswith('--') else arg[1:]
                if arg == '--all' or 'A' in short: everything = True
                if arg == '--update' or 'u' in short: update = True
                if arg == '--dry-run' or 'n' in short: dry_run = True
                continue
            paths += 1
            path = arg.removeprefix(':/').removeprefix(':(top)')
            path = path.rstrip('*/') if path != '/' else path
            normalized = os.path.normpath(path)
            if normalized == '/' or all(part == '..' for part in normalized.split('/') if part != '.'): broad = True
        # With a path, -u is narrower than a plain add: it leaves untracked files alone.
        if not dry_run and (everything or broad or (update and not paths)): print('deny'); sys.exit(0)
except ValueError:
    print('fallback'); sys.exit(0)
except Exception:
    if re.search(r'\bgit\b', command) and re.search(r'\badd\b', command): print('deny')
PY
  )
else
  result=fallback
fi
# Keep grep from closing a pipe early and making the writer fail under pipefail.
if [ "$result" = fallback ] && grep -Eq "$pattern" <<<"$cmd"; then result=deny; fi
if [ "$result" = deny ]; then
  jq -nc '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"Blocked: stage specific paths instead of adding files in bulk. Use git add <path>, or git add -u -- <path> to leave untracked files out; both also stage deletions under that path."}}'
else
  echo '{}'
fi
