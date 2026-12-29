#!/usr/bin/env bash
# PreToolUse(Bash) gate: refuse a `git checkout -- <path>` / `git restore <path>`
# that would silently discard uncommitted work.
#
# The sibling rule in settings.json already blocks `git checkout <ref> -- .`,
# because that form once wiped eleven files. It does not catch the single-path
# form, and that form has destroyed work twice in one session:
#
#   1. Six mermaid label fixes in docs/manual/cui/skat.md, reverted by a
#      `git checkout --` that was only meant to undo a deliberately broken
#      test fixture in the same file.
#   2. A `LetItRide() -> LetItRideAction()` doc fix, reverted the same way
#      while running negative controls against the file it lived in.
#
# Both times the command did exactly what it was asked to and the loss was
# silent -- `git checkout --` prints nothing on success, so the next green test
# run looks like confirmation rather than like the fix having vanished.
#
# This is NOT a blanket block: discarding changes is a legitimate thing to want.
# It fires only when a named path actually has uncommitted modifications, which
# is precisely the case where the command is unrecoverable. `git stash push`
# does the same job and keeps the work reachable.
#
# `git restore --staged <path>` only rewrites the index, so it is left alone.
# lib/shell_segments.py reads the command and names its known limits. switch
# --discard-changes, reset --hard, and clean are outside this guard.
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
payload=$(cat)
cmd=$(printf '%s' "$payload" | jq -r '.tool_input.command // ""')
if ! command -v python3 >/dev/null 2>&1; then
  if printf '%s\n' "$cmd" | grep -Eq '(^|[;&|()[:space:]])git([[:space:]]+(-C|-c|--git-dir|--work-tree|--namespace|--exec-path)(=[^[:space:]]+)?([[:space:]]+[^[:space:];&|()]+)?|[[:space:]]+--no-pager)*[[:space:]]+(restore|checkout)([[:space:];&|()]|$)'; then
    jq -nc '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"Blocked: cannot safely inspect restore or checkout because python3 is required; install python3 to check whether tracked changes would be overwritten."}}'
  else
    echo '{}'
  fi
  exit 0
fi
# The command comes through a file descriptor, because a long one does not fit into an argument.
python3 -I -B - "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/shell_segments.py" 3< <(printf '%s' "$cmd") <<'PY'
import importlib.util, json, os, re, subprocess, sys
parser_path = sys.argv[1]
with open(3, encoding='utf-8', errors='replace') as text: source = text.read()
def deny(reason):
    print(json.dumps({'hookSpecificOutput': {'hookEventName':'PreToolUse','permissionDecision':'deny','permissionDecisionReason':reason}}))
spec = importlib.util.spec_from_file_location('shell_segments', parser_path)
module = importlib.util.module_from_spec(spec)
try:
    spec.loader.exec_module(module)
    hook_cwd = os.getcwd()
    commands = module.commands(source, hook_cwd)
except Exception:
    fallback = r'\bgit(?:\s+(?:-C|-c|--git-dir|--work-tree|--namespace|--exec-path)(?:=\S+|\s+[^\s;&|()]+)|\s+--no-pager)*\s+(?:restore|checkout)\b'
    if re.search(fallback, source): deny('Blocked: could not parse a restore or checkout command safely.')
    else: print('{}')
    sys.exit(0)
def status(path, root, untracked):
    # Only a path from a commit can overwrite an untracked file.
    files = '--untracked-files=' + ('all' if untracked else 'no')
    try:
        target_common = subprocess.run(['git','-C',root,'rev-parse','--git-common-dir'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        hook_common = subprocess.run(['git','rev-parse','--git-common-dir'],cwd=hook_cwd,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        # rev-parse runs neither fsmonitor nor filters; status can run both from
        # the target's own config, and this guard runs before approval.
        if target_common.returncode == 0:
            target_dir = os.path.realpath(os.path.join(root,target_common.stdout.strip()))
            hook_dir = os.path.realpath(os.path.join(hook_cwd,hook_common.stdout.strip())) if hook_common.returncode == 0 else None
            if target_dir != hook_dir:
                deny('Blocked: this path is in a different repository and cannot be inspected safely; use `git stash push -- <path>` to preserve and restore the work.')
                sys.exit(0)
        result = subprocess.run(['git','-C',root,'-c','core.fsmonitor=false','status','--porcelain',files,'--',path],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        if result.returncode == 0: return bool(result.stdout.strip())
        retry = subprocess.run(['git','-c','core.fsmonitor=false','status','--porcelain',files,'--',path],cwd=hook_cwd,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        if retry.returncode == 0: return bool(retry.stdout.strip())
        inside = subprocess.run(['git','rev-parse','--is-inside-work-tree'],cwd=hook_cwd,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode == 0
        return inside
    except OSError: return True
for name, args, cwd in commands:
    if name!='git': continue
    root, op, a = module.git_call(args, cwd)
    if op not in {'restore','checkout'}: continue
    paths=[]; from_commit=False
    if op=='restore':
        staged=worktree=False; j=0
        while j<len(a):
            x=a[j]; j+=1
            if x=='--': paths.extend(a[j:]); break
            if x=='--staged': staged=True
            elif x=='--worktree': worktree=True
            elif x=='--source': from_commit=True; j+=1
            elif x.startswith('--source='): from_commit=True
            elif x.startswith('-') and not x.startswith('--'):
                flags, source_flag, ref = x.partition('s')
                staged |= 'S' in flags; worktree |= 'W' in flags
                from_commit |= bool(source_flag)
                if source_flag and not ref: j+=1
            elif not x.startswith('-'): paths.append(x)
        if staged and not worktree: continue
    else:
        if '--' in a:
            paths=a[a.index('--')+1:]
            from_commit=any(not x.startswith('-') for x in a[:a.index('--')])
        else:
            positional=[]; j=0; skip=False
            while j<len(a):
                x=a[j]
                if skip: skip=False; j+=1; continue
                if module.takes_new_branch(x): skip=True; j+=1; continue
                if x.startswith('-'): j+=1; continue
                positional.append(x); j+=1
            if positional:
                resolves=subprocess.run(['git','-C',root,'rev-parse','--verify',f'{positional[0]}^{{commit}}'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0
                if not resolves and len(positional)==1 and not set(positional[0])&set('*?[:\\') and not os.path.lexists(os.path.join(root,positional[0])):
                    # git makes a local branch when only a remote has one of this name.
                    remote=subprocess.run(['git','-C',root,'for-each-ref','refs/remotes/*/'+positional[0]],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
                    resolves=bool(remote.stdout.strip())
                paths=positional[1:] if resolves else positional
                from_commit=resolves and len(positional)>1
            if any(x=='--force' or (x.startswith('-') and not x.startswith('--') and 'f' in x and not x.startswith(('-b','-B'))) for x in a): paths+=[':/']
    if any(status(path,root,from_commit) for path in paths):
        deny('Blocked: this restore or checkout would overwrite tracked uncommitted changes.')
        sys.exit(0)
print('{}')
PY
