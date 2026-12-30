#!/usr/bin/env bash
set -uo pipefail

HOOK="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/doc-drift-commit.sh"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cd "$TMP" || exit 1
git init -q .
git config user.email t@example.com
git config user.name test

fail=0
run() {
  local expect=$1 desc=$2 cmd=$3 out blocked=pass
  out=$(printf '{"tool_input":{"command":%s}}' "$(printf '%s' "$cmd" | jq -Rs .)" | bash "$HOOK")
  printf '%s' "$out" | jq -e . >/dev/null 2>&1 || { echo "  FAIL  $desc: invalid JSON: $out"; fail=1; return; }
  printf '%s' "$out" | grep -q '"permissionDecision":"deny"' && blocked=block
  if [ "$blocked" = "$expect" ]; then echo "  ok    $desc ($expect)"; else echo "  FAIL  $desc: expected $expect, got $blocked -- $out"; fail=1; fi
}
clear_index() { git read-tree --empty; }

echo 'doc-drift-commit:'
run pass 'non-commit command is ignored' 'git status'

mkdir -p docs/adr
printf '# ADR\n' > docs/adr/0100-test.md
git add docs/adr/0100-test.md
run block 'new ADR requires index' 'git commit -m x'
printf '# ADR index\n' > docs/adr/README.md
git add docs/adr/README.md
run pass 'new ADR with index is allowed' 'git commit -m x'
clear_index

mkdir -p internal/infrastructure/web
printf 'mux.HandleFunc("POST /new", handler)\n' > internal/infrastructure/web/routes.go
git add internal/infrastructure/web/routes.go
run block 'new registered route requires OpenAPI' 'git commit -m x'
mkdir -p api
printf 'openapi: 3.0.0\n' > api/openapi.yaml
git add api/openapi.yaml
run pass 'new route with OpenAPI is allowed' 'git commit -m x'
clear_index

mkdir -p internal/infrastructure/games docs/manual
printf 'var registry = []*Game{\n\t{Name: "newgame", Category: CategorySolo},\n}\n' > internal/infrastructure/games/registry.go
git add internal/infrastructure/games/registry.go
run block 'new game reports each missing document' 'git commit -m x'
printf 'new game\n' > README.md
printf 'new game\n' > docs/games.md
printf 'manual\n' > docs/manual/newgame.md
git add README.md docs/games.md docs/manual/newgame.md
run pass 'new game with all documents is allowed' 'git commit -m x'
clear_index

# A changed existing entry has no added registry literal.
printf 'var registry = []*Game{\n\t{Name: "existing", Category: CategorySolo},\n}\n' > internal/infrastructure/games/registry.go
git add internal/infrastructure/games/registry.go
git commit -qm base
sed -i 's/CategorySolo/CategoryClassic/' internal/infrastructure/games/registry.go
git add internal/infrastructure/games/registry.go
run pass 'existing game entry edit does not require docs' 'git commit -m x'

# Many staged paths exercise the large-output grep path while the required ADR
# index appears near the beginning of the sorted list.
clear_index
mkdir -p docs/adr
printf '# ADR\n' > docs/adr/0101-large.md
printf '# index\n' > docs/adr/README.md
git add docs/adr/0101-large.md docs/adr/README.md
for i in $(seq -w 1 4000); do printf x > "zz-long-longlonglonglonglong-$i"; done
git add -- 'zz-long-*'
run pass 'ADR with index and many staged paths is allowed' 'git commit -m x'

# A category-only edit of an existing first registry entry must not look new
# even when the baseline registry is larger than a pipe buffer.
clear_index
mkdir -p internal/infrastructure/games
{
  printf 'var registry = []*Game{\n'
  printf '\t{Name: "existing0001", Category: CategorySolo},\n'
  for i in $(seq -w 2 9000); do printf '\t{Name: "existing%s", Category: CategorySolo},\n' "$i"; done
  printf '}\n'
} > internal/infrastructure/games/registry.go
git add internal/infrastructure/games/registry.go
git commit -qm 'large registry baseline'
sed -i '0,/CategorySolo/s//CategoryClassic/' internal/infrastructure/games/registry.go
git add internal/infrastructure/games/registry.go
run pass 'category edit in large registry is allowed' 'git commit -m x'

# A new game requiring the manual path check remains allowed with many staged
# paths when all documentation is present.
clear_index
printf 'var registry = []*Game{\n\t{Name: "brandnew", Category: CategorySolo},\n}\n' > internal/infrastructure/games/registry.go
printf 'new game\n' > README.md
printf 'new game\n' > docs/games.md
printf 'manual\n' > docs/manual/brandnew.md
git add README.md docs/games.md docs/manual/brandnew.md internal/infrastructure/games/registry.go
for i in $(seq -w 1 4000); do printf x > "zz-manual-manualmanualmanualmanual-$i"; done
git add -- 'zz-manual-*'
run pass 'new game with manual and many paths is allowed' 'git commit -m x'

exit "$fail"
