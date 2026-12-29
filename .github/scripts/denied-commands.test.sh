#!/usr/bin/env bash
set -euo pipefail
python3 -I -B - <<'PY'
import collections
import concurrent.futures
import json
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip())
temporary = tempfile.TemporaryDirectory()
repo = Path(temporary.name)
subprocess.run(['git', 'init', '-q', str(repo)], check=True)
(repo / 'frontend').mkdir()
for name in ('README.md', 'frontend/a.txt'):
    (repo / name).write_text('original\n')
subprocess.run(['git', '-C', str(repo), 'add', 'README.md', 'frontend/a.txt'], check=True)
tree = subprocess.check_output(['git', '-C', str(repo), 'write-tree'], text=True).strip()
commit = subprocess.check_output(['git', '-C', str(repo), 'hash-object', '-t', 'commit', '-w', '--stdin'], input=f'tree {tree}\nauthor test <t@example.com> 0 +0000\ncommitter test <t@example.com> 0 +0000\n\ninitial\n', text=True).strip()
for ref in ('HEAD', 'refs/heads/other'):
    subprocess.run(['git', '-C', str(repo), 'update-ref', ref, commit], check=True)
for name in ('README.md', 'frontend/a.txt'):
    (repo / name).write_text('modified\n')
# With an empty index every commit is denied for being empty, which would hide a
# guard that no longer looks at the options.
(repo / 'staged.txt').write_text('staged\n')
subprocess.run(['git', '-C', str(repo), 'add', 'staged.txt'], check=True)
path = root / '.claude/hooks/denied-commands.json'
guards = {
    '.claude/hooks/git-restore-guard.sh',
    '.claude/hooks/proc-kill-guard.sh',
    '.claude/hooks/unquoted-heredoc-backtick-guard.sh',
    '.claude/hooks/bulk-add-guard.sh',
    '.claude/hooks/commit-sanity.sh',
    '.agents/hooks/git-safety-guard.py',
}
try:
    entries = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(entries, list) or any(
        not isinstance(entry, dict) or set(entry) != {'guard', 'command'}
        or not all(isinstance(v, str) and v for v in entry.values())
        or entry['guard'] not in guards for entry in entries
    ):
        raise ValueError('invalid entry or unknown guard')
    counts = collections.Counter(entry['guard'] for entry in entries)
    if len(entries) < 100 or any(counts[guard] < 5 for guard in guards):
        raise ValueError(f'insufficient cases: total={len(entries)}, per guard={dict(counts)}')
    if len({(entry['guard'], entry['command']) for entry in entries}) != len(entries):
        raise ValueError('duplicate cases')
except (OSError, ValueError) as error:
    print(f'denied commands: {error}', file=sys.stderr)
    sys.exit(1)

def check(entry):
    guard, command = entry['guard'], entry['command']
    agent = guard.endswith('.py')
    payload = {'toolCall': {'name': 'run_command', 'args': {'CommandLine': command}}} if agent else {'tool_input': {'command': command}}
    try:
        result = subprocess.run(['python3' if agent else 'bash', str(root / guard)],
                                input=json.dumps(payload), text=True, capture_output=True, timeout=30, cwd=repo)
        if result.returncode:
            raise ValueError(f'exit {result.returncode}: {result.stderr.strip()}')
        output = json.loads(result.stdout)
        decision = output.get('decision') if agent else output.get('hookSpecificOutput', {}).get('permissionDecision')
        if decision != 'deny':
            raise ValueError(f'expected deny, got {result.stdout!r}')
    except (OSError, ValueError, AttributeError, subprocess.TimeoutExpired) as error:
        return f'{guard}: {command!r}: {error}'
    return None

with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
    failures = list(filter(None, pool.map(check, entries)))
if failures:
    print('\n'.join(failures), file=sys.stderr)
    sys.exit(1)
print(f'denied commands: {len(entries)} cases passed ({dict(counts)})')
PY
