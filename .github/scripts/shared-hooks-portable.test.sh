#!/usr/bin/env bash
set -euo pipefail
root=$(git rev-parse --show-toplevel)
python3 -I -B - "$root" <<'PY'
import concurrent.futures
import os
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(sys.argv[1])
manifest = root / '.claude/hooks/shared-hooks.manifest'
paths = [line for line in manifest.read_text().splitlines() if line and not line.startswith('#')]
missing = [p for p in paths if not (root / p).is_file()]
if missing:
    sys.exit('missing manifest files: ' + ', '.join(missing))
with tempfile.TemporaryDirectory() as tmp:
    repo = Path(tmp)
    def git(*args, **kwargs):
        return subprocess.check_output(['git', '-C', tmp, *args], text=True, **kwargs).strip()
    git('init', '-q')
    (repo / 'README.md').write_text('portable test\n')
    git('add', 'README.md')
    tree = git('write-tree')
    sha = git('hash-object', '-t', 'commit', '-w', '--stdin', input=f'tree {tree}\nauthor test <t@example.com> 0 +0000\ncommitter test <t@example.com> 0 +0000\n\ninitial\n')
    git('update-ref', 'HEAD', sha)
    env = dict(os.environ, SHARED_HOOKS_SOURCE=str(root))
    env.pop('SHARED_HOOKS_ROOT', None)
    (repo / 'scripts').mkdir()
    import shutil
    shutil.copy(root / 'scripts/shared-hooks.sh', repo / 'scripts/shared-hooks.sh')
    script = repo / 'scripts/shared-hooks.sh'
    subprocess.run(['bash', str(script), 'sync', git('rev-parse', 'HEAD')], cwd=repo, env=env, check=True)
    subprocess.run(['bash', str(script), 'check'], cwd=repo, env=env, check=True)
    tests = [p for p in paths if p.endswith('.test.sh')]
    if len(tests) < 5:
        sys.exit(f'too few distributed tests: {len(tests)}')
    def run(path):
        result = subprocess.run(['bash', str(repo / path)], cwd=repo, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        return path, result.returncode, result.stdout
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(run, tests))
    failed = [(p, out) for p, code, out in results if code]
    for path, out in failed:
        print(f'FAIL {path}\n{out}', file=sys.stderr)
    if failed:
        sys.exit(1)
    print(f'portable: {len(tests)} distributed tests passed')
PY
