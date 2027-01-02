#!/usr/bin/env bash
set -euo pipefail

full=$(printf 'unit=full\ne2e=full\ne2e-shards=3\ne2e-grep=\ngo=true')
with_shard_status() {
  local result=$1
  if [[ ${SHARD+x} ]]; then
    local count skip=false
    count=$(sed -n 's/^e2e-shards=//p' <<< "$result")
    if [[ "$count" =~ ^[0-9]+$ ]] && [[ "$SHARD" =~ ^[0-9]+$ ]]; then
      if (( count == 0 || SHARD > count )); then skip=true; fi
    else
      # Unknown shard metadata fails open to the full E2E suite.
      result=$full
    fi
    result+=$'\nskip-e2e='"$skip"
  fi
  printf '%s\n' "$result" >> "$GITHUB_OUTPUT"
}
if [[ "${GITHUB_EVENT_NAME:-}" != pull_request ]] || ! git rev-parse --verify HEAD^2 >/dev/null 2>&1 || ! command -v bun >/dev/null 2>&1; then
  with_shard_status "$full"
  exit 0
fi
if ! output=$(bun frontend/scripts/select-tests.mjs HEAD^1); then
  with_shard_status "$full"
  exit 0
fi
for key in unit e2e e2e-shards e2e-grep go; do
  if ! grep -q "^${key}=" <<< "$output"; then
    with_shard_status "$full"
    exit 0
  fi
done
with_shard_status "$output"
