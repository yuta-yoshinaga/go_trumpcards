#!/usr/bin/env bash
# Every file that the Dockerfile copies must be in the Render build filters.
# A path missing there means that a change to it is never deployed, without any error.
set -uo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)

# missing <Dockerfile> <filters>: print the copied paths that no filter covers.
missing() {
  python3 -I - "$1" "$2" <<'PY'
import re, sys
docker = open(sys.argv[1]).read().replace('\\\n', ' ')
filters = [line.strip() for line in open(sys.argv[2]) if line.strip() and line[0] not in '#!']

def covered(path):
    return any(path == f or f.endswith('/**') and (path + '/').startswith(f[:-2]) for f in filters)

sources = ['Dockerfile', '.dockerignore']
for line in docker.splitlines():
    words = line.split()
    if not words or words[0].upper() not in ('COPY', 'ADD') or any(w.startswith('--from=') for w in words):
        continue
    sources += [w.rstrip('/') for w in words[1:-1] if not w.startswith('--')]
if len(sources) < 3:
    sys.exit('no COPY line found')
if 'cmd' in sources:
    # All of cmd/ is copied, but only the packages that go build names are used.
    sources.remove('cmd')
    built = re.findall(r'\./(cmd/[\w/-]+)', docker)
    sources += built or ['cmd']
print('\n'.join(s for s in sources if not covered(s)))
PY
}

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fail=0
expect() { # expect <description> <wanted output> <Dockerfile> <filters>
  local got
  got=$(missing "$3" "$4" 2>&1)
  if [ "$got" = "$2" ]; then echo "  ok    $1"; else echo "  FAIL  $1: expected '$2', got '$got'"; fail=1; fi
}

filters="$root/.github/render-build-filters.txt"
echo 'render-build-filters:'
expect 'every copied path has a filter' '' "$root/Dockerfile" "$filters"
grep -v '^docs/manual/cui' "$filters" > "$tmp/filters"
expect 'a missing directory is found' 'docs/manual/cui' "$root/Dockerfile" "$tmp/filters"
grep -v '^cmd/server' "$filters" > "$tmp/filters"
expect 'a missing Go command is found' 'cmd/server' "$root/Dockerfile" "$tmp/filters"
grep -v '^go.sum' "$filters" > "$tmp/filters"
expect 'a missing file is found' 'go.sum' "$root/Dockerfile" "$tmp/filters"
{ cat "$root/Dockerfile"; echo 'COPY --chown=a:b assets/new ./x'; } > "$tmp/Dockerfile"
expect 'a new COPY line is found' 'assets/new' "$tmp/Dockerfile" "$filters"
echo 'FROM scratch' > "$tmp/Dockerfile"
expect 'a Dockerfile without COPY is an error' 'no COPY line found' "$tmp/Dockerfile" "$filters"
exit "$fail"
