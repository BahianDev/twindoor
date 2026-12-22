#!/usr/bin/env bash
# Keeps the deployed contracts from being archived. Testnet keeps an entry for
# about 7 days unless someone pays to extend it, and contract code is by far
# the expensive part. Run it again before the period ends.
#
#   DAYS_ALIVE=<days from now>   default: 14
#   ESCROW_PAYER, TOKEN_PAYER, VAULT_PAYER=<stellar-cli identities>
#
# The three contracts are extended in parallel, so each needs its own payer.
set -euo pipefail
cd "$(dirname "$0")/.."

CONFIG="web/src/contracts/testnet.json"
LEDGERS=$((${DAYS_ALIVE:-14} * 17280)) # about 5 seconds per ledger

extend() {
  local name="$1" payer="$2" id wasm_hash
  id="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1]))[process.argv[2]]' "$CONFIG" "$name")"
  if ! wasm_hash="$(stellar contract fetch --network testnet --id "$id" | shasum -a 256 | cut -d' ' -f1)"; then
    echo "Could not read $name ($id) from testnet." >&2
    return 1
  fi
  stellar contract extend --network testnet --source-account "$payer" \
    --ledgers-to-extend "$LEDGERS" --id "$id"
  stellar contract extend --network testnet --source-account "$payer" \
    --ledgers-to-extend "$LEDGERS" --wasm-hash "$wasm_hash"
  echo "$name is alive for ${DAYS_ALIVE:-14} days"
}

extend escrow "${ESCROW_PAYER:-twindoor-tenant}" &
escrow=$!
extend token "${TOKEN_PAYER:-twindoor-landlord}" &
token=$!
extend vault "${VAULT_PAYER:-twindoor-admin}" &
vault=$!

status=0
for job in "$escrow" "$token" "$vault"; do wait "$job" || status=1; done
exit "$status"
