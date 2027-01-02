#!/usr/bin/env bash
# Build one or more workers and check wrangler's 64 MiB uncompressed upload limit.
#
# Mirrors the Makefile's build_worker macro exactly (same flags, same wasm-opt
# pass) so the numbers match CI byte for byte -- verified on extra2, which
# measured 594139 raw / 232016 gzip both locally and in CI. `make` is not
# installed on every dev box, which is why this exists as a shell script.
#
# Usage: measure.sh [worker ...]     (default: all fourteen)
set -euo pipefail

cd "$(dirname "$0")/../../../.."
GOMODCACHE=$(go env GOMODCACHE)
TOOLCHAIN_BIN="$GOMODCACHE/golang.org/toolchain@v0.0.1-go1.27.5.linux-amd64/bin"
if [ -d "$TOOLCHAIN_BIN" ]; then
  export PATH="$TOOLCHAIN_BIN:$HOME/.local/opt/tinygo/bin:$PATH"
else
  export PATH="$HOME/.local/opt/tinygo/bin:$PATH"
fi
export GOTOOLCHAIN=local          # pin the Go toolchain CI uses (1.27) so sizes match CI

# Build the list as an array. `for w in "${@:-a b c}"` looks equivalent but is not:
# with no arguments bash substitutes the default *inside the quotes*, so it iterates
# once with all six names as a single string and tinygo gets one invalid -tags value.
workers=("$@")
if [ ${#workers[@]} -eq 0 ]; then
  workers=(casino classic solo extra extra2 extra3 extra4 extra5 extra6 extra7 extra8 extra9 extra10 extra11)
fi

for w in "${workers[@]}"; do
  mkdir -p "workers/$w/build"
  go run github.com/syumai/workers-go/cmd/workers-assets-gen -mode=tinygo -o "workers/$w/build" >/dev/null
  GOEXPERIMENT=nojsonv2 tinygo build -tags "$w" -o "workers/$w/build/app.wasm" -target wasm \
    -stack-size=128KB -no-debug -opt=z "./cmd/workers/$w"
  wasm-opt --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
    -Oz "workers/$w/build/app.wasm" -o "workers/$w/build/app.wasm"
  bun scripts/check-worker-size.ts "workers/$w"
done
