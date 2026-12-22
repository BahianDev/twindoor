#!/usr/bin/env bash
# Builds and deploys token, vault and escrow to testnet, funds the yield
# reserve and writes web/src/contracts/testnet.json.
#
#   SOURCE=<stellar-cli identity>   account that deploys (default: twindoor-admin)
#   MIN_WINDOW=<seconds>            shortest deadline allowed (default: 60)
set -euo pipefail
cd "$(dirname "$0")/.."

SOURCE="${SOURCE:-twindoor-admin}"
MIN_WINDOW="${MIN_WINDOW:-60}"
RPC_URL="https://soroban-testnet.stellar.org"
PASSPHRASE="Test SDF Network ; September 2015"
RESERVE_PER_MINT=1000000000000 # 100,000 tBRL, the token's cap per call
OUT="web/src/contracts/testnet.json"

if [ ! -x web/node_modules/.bin/stellar-js ]; then
  echo "Run 'npm --prefix web install' first." >&2
  exit 1
fi

deploy() {
  local wasm="$1"
  shift
  stellar contract deploy --network testnet --source-account "$SOURCE" \
    --wasm "target/wasm32v1-none/release/$wasm.wasm" "$@"
}

stellar contract build
./scripts/generate-bindings.sh

DEPLOY_LEDGER="$(curl -fsS "$RPC_URL" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}' |
  node -pe 'JSON.parse(require("fs").readFileSync(0)).result.sequence')"

echo "Deploying with '$SOURCE'..."
TOKEN="$(deploy test_token)"
echo "token   $TOKEN"
VAULT="$(deploy vault -- --token "$TOKEN")"
echo "vault   $VAULT"
ESCROW="$(deploy escrow -- --token "$TOKEN" --vault "$VAULT" --min_window "$MIN_WINDOW")"
echo "escrow  $ESCROW"

stellar contract invoke --network testnet --source-account "$SOURCE" \
  --id "$TOKEN" -- mint --to "$VAULT" --amount "$RESERVE_PER_MINT" >/dev/null
echo "reserve funded with 100,000 tBRL"

cat >"$OUT" <<JSON
{
  "network": "testnet",
  "rpcUrl": "$RPC_URL",
  "passphrase": "$PASSPHRASE",
  "token": "$TOKEN",
  "vault": "$VAULT",
  "escrow": "$ESCROW",
  "deployLedger": $DEPLOY_LEDGER
}
JSON
echo "wrote $OUT"
