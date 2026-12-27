#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PYTHONDONTWRITEBYTECODE=1 python3 -B - "$SCRIPT_DIR/lib/shell_segments.py" <<'PY'
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("shell_segments", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
assert module.segments('git restore ' + chr(92) + '\n README.md') == [['git', 'restore', 'README.md']]
assert module.segments('echo $((1<<2))\ngit restore x') == [['echo', '$((1<<2))'], ['git', 'restore', 'x']]
assert module.segments('cat <<< "hi"\ngit restore x')[-1] == ['git', 'restore', 'x']
assert module.segments("cat <<'EOF'\ngit restore x\nEOF\ngit status") == [['cat'], ['git', 'status']]
assert module.segments('git restore x 2>&1 | tail -3') == [['git', 'restore', 'x'], ['tail', '-3']]
assert module.segments("git commit -m $'don\\'t' # comment") == [['git', 'commit', '-m', "don't"]]
assert module.segments('echo ${#x} a#b') == [['echo', '${#x}', 'a#b']]
try:
    module.segments('git restore "x')
except ValueError:
    pass
else:
    raise AssertionError('unclosed quote did not raise ValueError')
PY
echo 'shell-segments: all cases passed'
