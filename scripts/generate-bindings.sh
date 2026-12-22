#!/usr/bin/env bash
# Regenerates the TypeScript clients in web/src/contracts from the built WASM.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for name in escrow vault test_token; do
  web/node_modules/.bin/stellar-js generate \
    --wasm "target/wasm32v1-none/release/$name.wasm" \
    --contract-name "$name" --output-dir "$tmp/$name" --overwrite >/dev/null
  mkdir -p "web/src/contracts/$name"
  cp "$tmp/$name"/src/*.ts "web/src/contracts/$name/"
done
