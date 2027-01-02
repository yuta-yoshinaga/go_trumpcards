#!/usr/bin/env bash
set -euo pipefail
script="$(cd "$(dirname "$0")" && pwd)/select-tests.sh"
repo="$(cd "$(dirname "$script")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }
git init -q "$work/repo"
cd "$work/repo"
git config user.email test@example.com
git config user.name test
echo base > file
git add file
git commit -qm base
git checkout -qb pr
echo pr > file
git commit -qam pr
GITHUB_OUTPUT="$work/out" GITHUB_EVENT_NAME=pull_request bash "$script"
grep -qx 'unit=full' "$work/out" || fail 'missing fallback unit'
grep -qx 'e2e-shards=3' "$work/out" || fail 'missing fallback shard count'

: > "$work/out"
GITHUB_OUTPUT="$work/out" GITHUB_EVENT_NAME=push bash "$script"
grep -qx 'go=true' "$work/out" || fail 'non-PR event did not select full'

git branch side HEAD^1
git switch side -q
echo side > other-file
git add other-file
git commit -qm side
git switch pr -q
git merge -q --no-edit side

: > "$work/out"
GITHUB_OUTPUT="$work/out" GITHUB_EVENT_NAME=pull_request PATH="/usr/bin:/bin" bash "$script"
grep -qx 'go=true' "$work/out" || fail 'missing Bun did not select full'

mkdir -p "$work/bin"
cat > "$work/bin/bun" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "${SELECT_OUTPUT:-unit=some}"
EOF
chmod +x "$work/bin/bun"
: > "$work/out"
SELECT_OUTPUT='unit=some' GITHUB_OUTPUT="$work/out" GITHUB_EVENT_NAME=pull_request PATH="$work/bin:/usr/bin:/bin" bash "$script"
grep -qx 'e2e=full' "$work/out" || fail 'incomplete output did not select full'

check_shard() {
  local count=$1 shard=$2 expected=$3 output
  output=$'unit=some\ne2e=some\ne2e-shards='"$count"$'\ne2e-grep=x\ngo=false'
  : > "$work/out"
  SELECT_OUTPUT="$output" SHARD="$shard" GITHUB_OUTPUT="$work/out" GITHUB_EVENT_NAME=pull_request PATH="$work/bin:/usr/bin:/bin" bash "$script"
  grep -qx "skip-e2e=$expected" "$work/out" || fail "e2e-shards=$count shard=$shard did not yield $expected"
  if [[ ! "$count" =~ ^[0-9]+$ ]]; then
    grep -qx 'e2e=full' "$work/out" || fail "invalid shard count did not select full"
    grep -qx 'e2e-shards=3' "$work/out" || fail 'invalid shard count did not restore full shard count'
  fi
}

for shard in 1 2 3; do check_shard 3 "$shard" false; done
check_shard 2 1 false
check_shard 2 2 false
check_shard 2 3 true
for shard in 1 2 3; do check_shard 0 "$shard" true; done
check_shard broken 1 false
check_shard '' 1 false

REPO_ROOT="$repo" python3 - <<'PY'
import os
from pathlib import Path
workflow = (Path(os.environ['REPO_ROOT']) / '.github/workflows/ci.yml').read_text()
e2e_job = workflow.split('  test-e2e:', 1)[1]
def step_if(name):
    marker = f'      - name: {name}\n'
    assert marker in e2e_job, f'missing test-e2e workflow step: {name}'
    step = e2e_job.split(marker, 1)[1].split('\n      - name:', 1)[0]
    for line in step.splitlines():
        if line.startswith('        if: '):
            return line.removeprefix('        if: ')
    raise AssertionError(f'{name} has no if condition')

expected_conditions = {
    'Upload Playwright report': "${{ !cancelled() && steps.selection.outputs.skip-e2e != 'true' }}",
    'Install Playwright browsers': "${{ steps.selection.outputs.skip-e2e != 'true' && steps.pw-cache.outputs.cache-hit != 'true' }}",
    'Install Playwright OS dependencies': "${{ steps.selection.outputs.skip-e2e != 'true' && steps.pw-cache.outputs.cache-hit == 'true' }}",
    'Trim Go build cache': "${{ matrix.shard == 1 && github.ref == 'refs/heads/develop' }}",
    'Save Go build cache': "${{ matrix.shard == 1 && github.ref == 'refs/heads/develop' }}",
}
for name, expected in expected_conditions.items():
    assert step_if(name) == expected, f'{name} condition differs: {step_if(name)!r}'

job = workflow.split('  test-backend:', 1)[1].split('\n  licenses-backend:', 1)[0]
restore = job.index('- name: Restore Go build cache')
clean = job.index('- name: Clear test cache on full-suite pushes')
tests = job.index('- name: Run backend tests with coverage')
assert restore < clean < tests, 'backend cache must restore, clean, then test'
assert 'testexpire.txt' in job[clean - 120:clean], 'cache ordering rationale comment is missing'
PY
echo 'ok select-tests'
