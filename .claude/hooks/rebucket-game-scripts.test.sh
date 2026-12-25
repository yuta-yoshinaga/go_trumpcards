#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPTS="$ROOT/.claude/skills/rebucket-game/scripts"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

python3 - "$SCRIPTS/move-game.py" <<'PY'
import importlib.util
import pathlib
import sys

path = pathlib.Path(sys.argv[1])
spec = importlib.util.spec_from_file_location("move_game", path)
mg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mg)

for bucket in mg.BUCKETS:
    line = "//go:build !js || !wasm || " + bucket
    assert mg.TAG_RE.findall(line) == [bucket], (bucket, mg.TAG_RE.findall(line))

casino_extra10 = "//go:build !js || !wasm || casino || extra10"
extra_extra11 = "//go:build !js || !wasm || extra || extra11"
assert set(mg.TAG_RE.findall(casino_extra10)) == {"casino", "extra10"}
assert set(mg.TAG_RE.findall(extra_extra11)) == {"extra", "extra11"}
PY

# Euchre.go defines sameColorSuit and FiveHundred.go (also extra11) calls it, so euchre
# alone strands a symbol; only the euchre+fivehundred unit is CLEAN. With the extra8-11
# tags unread, the standalone unit came out `[CLEAN] extra11 / euchre ... (retag 0)`.
python3 "$SCRIPTS/movability.py" --all > "$TMP/movability.txt"
if ! grep -qE '^extra11 +/ euchre / .*\(lose: +[1-9]' "$TMP/movability.txt"; then
  echo 'FAIL: movability.py --all does not report the standalone euchre unit as losing a symbol' >&2
  grep -E '/ euchre' "$TMP/movability.txt" >&2 || true
  exit 1
fi
if ! grep -qE '^\[CLEAN\] extra11 +/ euchre, fivehundred /' "$TMP/movability.txt"; then
  echo 'FAIL: movability.py --all no longer reports euchre+fivehundred as one CLEAN unit' >&2
  exit 1
fi

python3 "$SCRIPTS/crossrefs.py" extra5 euchre > "$TMP/crossrefs.txt"
if ! grep -q 'sameColorSuit' "$TMP/crossrefs.txt"; then
  echo 'FAIL: crossrefs.py extra5 euchre did not report sameColorSuit' >&2
  exit 1
fi

# A file tagged for several buckets is owned by one game but used by games in the others
# (#12199). klondike_tableau_card.go (solo || extra4) belongs to klondike in solo, and
# extra4's alaska uses it, so moving alaska to extra2 fails to compile.
python3 "$SCRIPTS/crossrefs.py" extra2 alaska > "$TMP/alaska.txt"
for sym in KlondikeTableauCard yukonFamilyGetHint yukonFamilyAllFaceUp yukonFamilyCheckGameClear; do
  if ! grep -qE "^    $sym +needed by" "$TMP/alaska.txt"; then
    echo "FAIL: crossrefs.py extra2 alaska did not report $sym" >&2
    exit 1
  fi
done

# BlackJackHand.go is already tagged casino, so moving banluck there lacks nothing from it.
python3 "$SCRIPTS/crossrefs.py" casino banluck > "$TMP/banluck.txt"
if grep -qE '^    (BlackJackHand|NewBlackJackHand|bjValue) ' "$TMP/banluck.txt"; then
  echo 'FAIL: crossrefs.py casino banluck reports symbols casino already compiles' >&2
  exit 1
fi

# Only files tagged for the source bucket can be a dependency: solo's scorpion compiles
# without the file declaring the type King, so its own use of that word is not a reference.
python3 "$SCRIPTS/crossrefs.py" extra2 scorpion > "$TMP/scorpion.txt"
if grep -qE '^    King +needed by' "$TMP/scorpion.txt"; then
  echo 'FAIL: crossrefs.py extra2 scorpion reports a symbol solo does not compile' >&2
  exit 1
fi

# The other direction: baccarat's BaccaratSideBet.go is also tagged extra8, so moving the
# blackjack games out of extra8 takes isSameValue away from it.
python3 "$SCRIPTS/crossrefs.py" extra2 blackjack doubleexposure spanish21 > "$TMP/blackjack.txt"
if ! grep -qE '^    isSameValue +used by' "$TMP/blackjack.txt"; then
  echo 'FAIL: crossrefs.py extra2 blackjack... did not report isSameValue as lost' >&2
  exit 1
fi
if grep -qE '^\[CLEAN\] extra8 +/ (.*, )?blackjack[,/ ]' "$TMP/movability.txt"; then
  echo 'FAIL: movability.py --all calls a unit CLEAN that takes isSameValue out of extra8' >&2
  exit 1
fi

# move-game.py leaves interfaces/freebet.go in extra8 because its name does not start with
# the type name FreeBetBlackjack, and it refers to the moved types as domain.X.
python3 "$SCRIPTS/crossrefs.py" casino freebet > "$TMP/freebet.txt"
if ! grep -qE '^    FreeBetBlackjackConfig +used by .*interfaces/freebet\.go' "$TMP/freebet.txt"; then
  echo 'FAIL: crossrefs.py casino freebet did not report the stranded interfaces/freebet.go' >&2
  exit 1
fi

# Same blind spot in movability.py: BaccaratSideBet.go calls isSameValue from
# BlackJackSideBet.go (extra8 || casino || extra10), owned by blackjack in extra8.
if ! grep -qE '^extra10 +/ baccarat / .*lack: +[1-9]' "$TMP/movability.txt"; then
  echo 'FAIL: movability.py --all does not report baccarat as lacking a symbol' >&2
  grep -E '/ baccarat /' "$TMP/movability.txt" >&2 || true
  exit 1
fi

if grep -n 'extra\[' "$SCRIPTS/movability.py" "$SCRIPTS/crossrefs.py"; then
  echo 'FAIL: hardcoded extra bucket regex returned' >&2
  exit 1
fi

printf 'rebucket-game script tests: PASS\n'
