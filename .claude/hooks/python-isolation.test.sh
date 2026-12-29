#!/usr/bin/env bash
set -uo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
hooks=(
  "$root/.claude/hooks/commit-sanity.sh"
  "$root/.claude/hooks/bulk-add-guard.sh"
  "$root/.claude/hooks/git-restore-guard.sh"
  "$root/.claude/hooks/proc-kill-guard.sh"
  "$root/.claude/hooks/unquoted-heredoc-backtick-guard.sh"
  "$root/.claude/hooks/worktree-branch-guard.sh"
  "$root/.agents/hooks/git-safety-guard.sh"
)
failures=0

for module in importlib json os re shlex subprocess pathlib csv; do
  printf "open('%s/PWNED','a').write('%s ')\n" "$tmp" "$module" > "$tmp/$module.py"
done
git -C "$tmp" init -q
commands=('git commit -m x' 'git add .' 'git restore a' 'pkill -f x' 'git branch -f a b' $'cat <<EOF\n`x`\nEOF')
count=0
for hook in "${hooks[@]}"; do
  if [[ ! -f $hook ]]; then
    echo "FAIL - missing hook ${hook#"$root"/}"
    failures=$((failures + 1))
    continue
  fi
  rm -f "$tmp/PWNED"
  for command in "${commands[@]}"; do
    payload=$(jq -nc --arg c "$command" '{tool_input:{command:$c},toolCall:{name:"run_command",args:{CommandLine:$c}}}')
    (cd "$tmp" && printf '%s\n' "$payload" | bash "$hook" >/dev/null 2>&1) || true
  done
  if [[ -e $tmp/PWNED ]]; then
    echo "FAIL - Python import escaped isolation in ${hook#"$root"/}"
    failures=$((failures + 1))
  fi
  count=$((count + 1))
done
if ((count < 7)); then
  echo "FAIL - checked only $count hooks (expected at least 7)"
  failures=$((failures + 1))
fi

rm -f "$tmp/PWNED"
(cd "$tmp" && python3 -c 'import json')
if [[ ! -e $tmp/PWNED ]]; then
  echo 'FAIL - unisolated control did not trigger the marker'
  failures=$((failures + 1))
fi

scripts=0
while IFS= read -r file; do
  scripts=$((scripts + 1))
  if grep -nE 'python3[[:space:]]+-' "$file" | grep -vE 'python3[[:space:]]+-I([[:space:]]|$)'; then
    echo "FAIL - Python execution lacks -I in ${file#"$root"/}"
    failures=$((failures + 1))
  fi
done < <(find "$root/.claude/skills" "$root/.claude/hooks" "$root/.agents/hooks" -type f -name '*.sh' ! -name '*.test.sh')
while IFS= read -r file; do
  if grep -nE 'python3[[:space:]]+-' "$file" | grep -vE 'python3[[:space:]]+-I([[:space:]]|$)'; then
    echo "FAIL - Python execution lacks -I in ${file#"$root"/}"
    failures=$((failures + 1))
  fi
done < <(find "$root/.claude/agents" -maxdepth 1 -type f -name '*.md')
if ((scripts < 10)); then
  echo "FAIL - checked only $scripts shell scripts"
  failures=$((failures + 1))
fi

if ((failures)); then
  echo "${failures} Python isolation check(s) failed" >&2
  exit 1
fi
echo "ok - isolated Python in $count hooks and checked $scripts shell scripts"
