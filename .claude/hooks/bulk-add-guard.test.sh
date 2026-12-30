#!/usr/bin/env bash
set -uo pipefail
hook="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/bulk-add-guard.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fail=0
run() {
  local expected=$1 command=$2 result
  result=$(jq -nc --arg cmd "$command" '{tool_input:{command:$cmd}}' | bash "$hook")
  if [ "$(printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecision // "pass"')" != "$expected" ]; then
    printf 'FAIL %s: %s\n' "$command" "$result"; fail=1
  else printf 'ok %s\n' "$command"; fi
}
run_long() {
  local expected=$1 command=$2 result decision
  result=$(printf '%s' "$command" | "$tmp/bin/jq" -Rs '{tool_input:{command:.}}' | bash "$hook")
  decision=$(printf '%s' "$result" | "$tmp/bin/jq" -r '.hookSpecificOutput.permissionDecision // "pass"')
  if [ "$decision" != "$expected" ]; then
    printf 'FAIL long case (expected %s, got %s)\n' "$expected" "$decision"; fail=1
  fi
}
for command in 'git add -A' 'git add --all path/' 'git add -u' 'git add --update' 'git add -Av' 'git add -uv' 'git add -u .' 'git add -u -- .' 'git add -A -- -n' 'git add . -- -nfile' "git add '.*'" 'git add -u -- src ..' 'git add .' 'git add ./' 'git add :/' 'git add :/*' 'git add *' "git add '*'" 'git add -- .' "bash -c 'git add .'" 'cd x && git add -A' 'git -C x add .' 'git add .>/dev/null'; do run deny "$command"; done
for command in 'git add -u -- src' 'git add -nA' 'git add -u src/a.ts' 'git add -- -A' 'git add path/to/file' 'git add -p file' 'git add .github/x' 'git add ./frontend/a.ts' "echo 'git add .'" 'git commit -m "git add ."' 'git add -n .' 'git add --dry-run .' $'cat <<EOF\ngit add .\nEOF'; do run pass "$command"; done
for command in 'git add ./*' 'git add **' 'git add ..' 'git add ../*' 'git add ":(top)"'; do run deny "$command"; done
for command in 'git add ../other/file' 'git add src/*' "git add '*.go'"; do run pass "$command"; done
reason=$(jq -nc '{tool_input:{command:"git add -A"}}' | bash "$hook")
if [[ "$reason" != *'git add <path>'* || "$reason" != *'deletions'* ]]; then echo 'FAIL staging guidance'; fail=1; fi
mkdir -p "$tmp/lib"
cp "$hook" "$tmp/bulk-add-guard.sh"
hook="$tmp/bulk-add-guard.sh"
printf 'raise RuntimeError()\n' > "$tmp/lib/shell_segments.py"
run deny 'git add file'
run pass 'ls'
printf 'x = 1\n' > "$tmp/lib/shell_segments.py"
run deny 'git add file'
run pass 'ls'
# Exercise the conservative fallback with an unreadable command and no Python.
hook="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/bulk-add-guard.sh"
run deny "git add . '"
run pass "git add file '"
mkdir "$tmp/bin"
for tool in bash cat jq dirname grep; do ln -s "$(command -v "$tool")" "$tmp/bin/$tool"; done
long_line=$(head -c 300000 /dev/zero | tr '\0' x)
saved_path=$PATH; PATH="$tmp/bin"
run deny 'git add -A path/'
run deny 'git add ./*'
run deny 'git add ..'
run pass 'git add path/to/file'
run_long deny $'git add -A\n'"$long_line"
run_long pass "$long_line"
PATH=$saved_path
exit "$fail"
