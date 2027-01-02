#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
GATE="$ROOT/.claude/skills/land-pr/scripts/merge-gate.sh"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin"
cat > "$TMP/bin/gh" <<'STUB'
#!/usr/bin/env bash
if [ "$1 $2" = 'pr view' ]; then
  echo 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
elif [ "$1 $2" = 'pr checks' ]; then
  case "$*" in
    *pending*) echo 0 ;;
    *length*) echo 12 ;;
    *fail*) echo '' ;;
  esac
elif [ "$1 $2" = 'run list' ]; then
  [[ " $* " == *' --limit 50 '* ]] || exit 90
  [ "${GH_FAIL:-0}" = 1 ] && exit 1
  printf '%s\n' "${GH_RUNS:-[{\"conclusion\":\"success\",\"headSha\":\"developsha\",\"url\":\"https://example/run/1\"}]}"
elif [ "$1 $2" = 'api repos/{owner}/{repo}/pulls/1/comments' ]; then
  echo '[]'
fi
STUB
chmod +x "$TMP/bin/gh"
run_case() {
  local name=$1 expected=$2 runs=${3:-'[{"conclusion":"success","headSha":"developsha","url":"https://example/run/1"}]'} failgh=${4:-0} override=${5:-0} out rc
  out=$(PATH="$TMP/bin:$PATH" GH_RUNS="$runs" GH_FAIL="$failgh" DEVELOP_RED_OK="$override" bash "$GATE" 1 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa 2>&1); rc=$?
  if [ "$expected" = pass ] && [ "$rc" -eq 0 ] && [[ "$out" == *'VERDICT: gate passed'* ]]; then echo "  ok    $name"; return; fi
  if [ "$expected" = blocked ] && [ "$rc" -ne 0 ] && [[ "$out" == *'VERDICT: BLOCKED'* ]]; then echo "  ok    $name"; return; fi
  echo "  FAIL  $name (rc=$rc): $out"; fail=1
}
fail=0
echo 'merge-gate:'
run_case success pass
run_case failure blocked '[{"conclusion":"failure","headSha":"badsha","url":"https://example/run/fail"}]'
run_case cancelled_latest_uses_prior_failure blocked '[{"conclusion":"cancelled","headSha":"newsha","url":"https://example/run/cancel"},{"conclusion":"failure","headSha":"oldsha","url":"https://example/run/fail"}]'
run_case gh_failure blocked '' 1
run_case develop_red_override pass '[{"conclusion":"failure","headSha":"badsha","url":"https://example/run/fail"}]' 0 1
[ "$fail" -eq 0 ] || exit 1
echo 'merge-gate: all cases passed'
