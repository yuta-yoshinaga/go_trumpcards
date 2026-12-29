#!/usr/bin/env bash
set -euo pipefail
if [ "$#" -ne 1 ]; then
  echo 'usage: denied-commands-kept.sh <base ref>' >&2
  exit 1
fi
path=.claude/hooks/denied-commands.json
if ! git cat-file -e "$1^{commit}" 2>/dev/null; then
  echo "invalid base ref: $1" >&2
  exit 1
fi
if ! git cat-file -e "$1:$path" 2>/dev/null; then
  echo "base has no $path"
  exit 0
fi
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
git show "$1:$path" > "$tmp"
root=$(git rev-parse --show-toplevel)
python3 -I -B - "$tmp" "$root/$path" <<'PY'
import json, sys

def entries(path):
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    if not isinstance(data, list) or any(not isinstance(x, dict) or set(x) != {'guard', 'command'} or not all(isinstance(v, str) for v in x.values()) for x in data):
        raise ValueError(f'invalid entries in {path}')
    return {(x['guard'], x['command']) for x in data}

try:
    missing = entries(sys.argv[1]) - entries(sys.argv[2])
except (OSError, ValueError) as e:
    print(e, file=sys.stderr)
    sys.exit(1)
for guard, command in sorted(missing):
    print(f'missing: {guard}: {command!r}', file=sys.stderr)
sys.exit(bool(missing))
PY
