#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
python3 -I -B - "$SCRIPT_DIR/lib/shell_segments.py" <<'PY'
import importlib.util
import os
import sys
import tempfile

spec = importlib.util.spec_from_file_location("shell_segments", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
cwd = os.getcwd()

assert module.commands('git restore ' + chr(92) + '\n README.md', cwd) == [('git', ['restore', 'README.md'], cwd)]
assert module.commands('echo $((1<<2))\ngit restore x', cwd) == [
    ('echo', ['$((1<<2))'], cwd), ('git', ['restore', 'x'], cwd)]
assert module.commands('cat <<< "hi"\ngit restore x', cwd)[-1] == ('git', ['restore', 'x'], cwd)
assert module.commands("cat <<'EOF'\ngit restore x\nEOF\ngit status", cwd) == [
    ('cat', [], cwd), ('git', ['status'], cwd)]
assert module.commands('git restore x 2>&1 | tail -3', cwd) == [
    ('git', ['restore', 'x'], cwd), ('tail', ['-3'], cwd)]
assert module.commands("git commit -m $'don\\'t' # comment", cwd) == [
    ('git', ['commit', '-m', "don't"], cwd)]
assert module.commands('echo ${#x} a#b', cwd) == [('echo', ['${#x}', 'a#b'], cwd)]
try:
    module.commands('git restore "x', cwd)
except ValueError:
    pass
else:
    raise AssertionError('unclosed quote did not raise ValueError')

with tempfile.TemporaryDirectory(dir=cwd) as subdir:
    assert module.commands('cd ' + subdir + ' && git push', cwd) == [('git', ['push'], subdir)]
assert module.commands('git push>/dev/null', cwd) == [('git', ['push'], cwd)]
assert module.commands("bash -c 'git commit -am x'", cwd) == [('git', ['commit', '-am', 'x'], cwd)]
PY
echo 'shell-segments: all cases passed'
