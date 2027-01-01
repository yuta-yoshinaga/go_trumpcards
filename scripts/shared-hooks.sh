#!/usr/bin/env bash
# Copy the shared agent safety hooks from repo-standards at a pinned commit, or check
# that the local copies still match it. See docs/shared-hooks.md in that repository.
#
#   shared-hooks.sh sync <40-digit commit SHA>
#   shared-hooks.sh check
set -euo pipefail
command -v python3 >/dev/null || { echo 'python3 is required' >&2; exit 1; }
export SHARED_HOOKS_ROOT=${SHARED_HOOKS_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
exec python3 -I -B - "$@" <<'PY'
import ast
import concurrent.futures
import difflib
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile

MANIFEST = '.claude/hooks/shared-hooks.manifest'
CONF = 'scripts/shared-hooks.conf'
root = Path(os.environ['SHARED_HOOKS_ROOT']).absolute()
source = os.environ.get('SHARED_HOOKS_SOURCE')

def die(message):
    print(message, file=sys.stderr)
    raise SystemExit(1)

def safe(path):
    current = root
    if current.is_symlink():
        return False
    for part in path.split('/'):
        current = current / part
        if current.is_symlink():
            return False
    return True

def fetch(path):
    if source is not None:
        return (Path(source) / path).read_bytes()
    url = 'https://raw.githubusercontent.com/yuta-yoshinaga/repo-standards/' + sha + '/' + path
    return subprocess.run(['curl', '-fsSL', '--retry', '5', '--retry-all-errors', '--max-time', '60', url], check=True, stdout=subprocess.PIPE).stdout

def parse(data):
    paths = []
    for line in data.decode('utf-8').splitlines():
        if not line or line.startswith('#'):
            continue
        if not re.fullmatch(r'\.?[A-Za-z0-9_][A-Za-z0-9_./-]*', line) or '..' in line or line in paths:
            raise ValueError('invalid or duplicate manifest path: ' + line)
        paths.append(line)
    if not paths:
        raise ValueError('empty manifest')
    return paths

def inspect_functions():
    library = root / '.claude/hooks/lib/shell_segments.py'
    try:
        if not safe('.claude/hooks/lib/shell_segments.py'):
            raise ValueError('symlink')
        tree = ast.parse(library.read_text())
        names = {n.name for n in tree.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))}
        for n in tree.body:
            if isinstance(n, (ast.Assign, ast.AnnAssign)):
                for target in (n.targets if isinstance(n, ast.Assign) else [n.target]):
                    if isinstance(target, ast.Name): names.add(target.id)
    except (OSError, SyntaxError, ValueError) as e:
        print(f'{library}: {e}', file=sys.stderr)
        return False
    ok = True
    for directory in (root / '.claude/hooks', root / '.agents/hooks'):
        if not directory.exists(): continue
        for file in directory.rglob('*'):
            if not file.is_file() or file.name.endswith('.test.sh') or file == library or file == root / MANIFEST: continue
            if '__pycache__' in file.relative_to(root).parts: continue
            try: text = file.read_text(encoding='utf-8')
            except (OSError, UnicodeError) as e:
                print(f'{file.relative_to(root)}: cannot read: {e}', file=sys.stderr); ok = False; continue
            lines = text.splitlines()
            relevant = [line for line in lines if 'shell_segments' in line and not re.match(r'^\s*#.*shell_segments(?:\.py)?', line)]
            if not relevant: continue
            modules = set(re.findall(r'\b([A-Za-z_]\w*)\s*=\s*(?:importlib\.util\.)?module_from_spec\s*\(', text))
            modules.update(alias or 'shell_segments' for alias in re.findall(r'\bimport\s+shell_segments(?:\s+as\s+([A-Za-z_]\w*))?', text))
            imports = []
            for m in re.finditer(r'\bfrom\s+shell_segments\s+import\s*(?:\(([^)]*)\)|([^\n;#(]+))', text):
                group = 1 if m.group(1) is not None else 2
                listed = re.sub(r'#[^\n]*', lambda c: ' ' * len(c.group()), m.group(group))
                for part in re.finditer(r'(?:^|,)\s*([A-Za-z_]\w*)', listed):
                    imports.append((part.group(1), text.count('\n', 0, m.start(group) + part.start(1)) + 1))
            references = imports[:]
            for module in modules:
                references.extend((m.group(1), text.count('\n', 0, m.start()) + 1) for m in re.finditer(r'\b' + re.escape(module) + r'\.([A-Za-z_]\w*)', text))
            rel = file.relative_to(root)
            if not modules and not imports:
                print(f'{rel}: cannot inspect shell_segments', file=sys.stderr); ok = False
            for name, line in references:
                if name == 'py': continue  # the file name in a path, not an attribute
                if name not in names:
                    print(f'{rel}:{line} {name}', file=sys.stderr); ok = False
    return ok

try:
    if len(sys.argv) < 2 or sys.argv[1] not in ('sync', 'check') or len(sys.argv) != (3 if sys.argv[1] == 'sync' else 2):
        die('usage: shared-hooks.sh sync <40-digit SHA> | check')
    mode = sys.argv[1]
    if mode == 'sync': sha = sys.argv[2]
    else:
        if not safe(CONF): die(CONF + ': symlink')
        config = (root / CONF).read_text().splitlines()
        commits = [line[7:] for line in config if line.startswith('commit=')]
        if len(commits) != 1: die('invalid commit configuration')
        sha = commits[0]
    if not re.fullmatch(r'[0-9a-f]{40}', sha): die('invalid SHA')
    manifest = fetch(MANIFEST)
    paths = parse(manifest)
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = {p: pool.submit(fetch, p) for p in paths}
        data = {}
        errors = []
        for p, future in futures.items():
            try: data[p] = future.result()
            except Exception as e: errors.append(f'{p}: {e}')
    if errors: die('\n'.join(errors))
    if MANIFEST in data and data[MANIFEST] != manifest: die('manifest changed during download')
    if mode == 'sync':
        for p in paths + [CONF]:
            if not safe(p): die(p + ': symlink')
        previous = root / MANIFEST
        if previous.is_file():
            for p in parse(previous.read_bytes()):
                if p not in paths: print('obsolete: ' + p, file=sys.stderr)
        # Write every file next to its destination first, so that a full disk or a
        # missing permission is found before anything is replaced.
        staged = []
        try:
            for p, content in [(p, data[p]) for p in paths] + [(CONF, ('commit=' + sha + '\n').encode())]:
                dest = root / p
                if dest.is_dir(): raise ValueError(p + ': is a directory')
                dest.parent.mkdir(parents=True, exist_ok=True)
                fd, tmp = tempfile.mkstemp(prefix='.shared-hooks-', dir=dest.parent)
                staged.append((tmp, dest))
                with os.fdopen(fd, 'wb') as out: out.write(content)
                os.chmod(tmp, 0o755 if p.endswith('.sh') else (stat.S_IMODE(dest.stat().st_mode) if dest.exists() else 0o644))
            for tmp, dest in staged: os.replace(tmp, dest)
        finally:
            for tmp, _ in staged:
                if os.path.exists(tmp): os.unlink(tmp)
    else:
        ok = True
        for p in paths:
            dest = root / p
            if not safe(p): print(p + ': symlink', file=sys.stderr); ok = False; continue
            if not dest.is_file(): print(p + ': missing', file=sys.stderr); ok = False; continue
            actual = dest.read_bytes()
            if actual != data[p]:
                print(p + ': differs', file=sys.stderr)
                diff = difflib.unified_diff(actual.decode('utf-8', 'replace').splitlines(True), data[p].decode('utf-8', 'replace').splitlines(True), fromfile=p, tofile='source/' + p)
                sys.stderr.writelines(diff)
                ok = False
            if p.endswith('.sh') and not (dest.stat().st_mode & (stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)):
                print(p + ': not executable', file=sys.stderr); ok = False
        if not inspect_functions(): ok = False
        if not ok: raise SystemExit(1)
    print(f'{mode}: {len(paths)} files {sha}')
except (OSError, ValueError, UnicodeError, subprocess.SubprocessError) as e:
    die(str(e))
PY
