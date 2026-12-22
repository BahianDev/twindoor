#!/usr/bin/env bash
# Runs one full agreement with a dispute on testnet, prints every transaction
# hash as a Markdown table and checks the final amounts.
#
#   ADMIN, LANDLORD, TENANT, RESOLVER=<stellar-cli identities>
#
# The last three must be different accounts. Create each identity with:
#   stellar keys generate <name> --network testnet --fund
set -euo pipefail
cd "$(dirname "$0")/.."

ADMIN="${ADMIN:-twindoor-admin}"
LANDLORD="${LANDLORD:-twindoor-landlord}"
TENANT="${TENANT:-twindoor-tenant}"
RESOLVER="${RESOLVER:-twindoor-resolver}"
CONFIG="web/src/contracts/testnet.json"
UNIT=10000000

config() { node -pe "JSON.parse(require('fs').readFileSync('$CONFIG'))['$1']"; }
address() {
  stellar keys address "$1" 2>/dev/null && return
  echo "Identity '$1' not found. Create it with:" >&2
  echo "  stellar keys generate $1 --network testnet --fund" >&2
  return 1
}
# Stands in for the salted hash of a file manifest, which the app computes.
salted_hash() { printf '%s:%s' "$(openssl rand -hex 32)" "$1" | openssl dgst -sha256 -r | cut -d' ' -f1; }

TOKEN="$(config token)"
ESCROW="$(config escrow)"
address "$ADMIN" >/dev/null
LANDLORD_ADDRESS="$(address "$LANDLORD")"
TENANT_ADDRESS="$(address "$TENANT")"
RESOLVER_ADDRESS="$(address "$RESOLVER")"
LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT

# send <label> <identity> <contract> <function and arguments...>
send() {
  local label="$1" source="$2" contract="$3" hash
  shift 3
  if ! RESULT="$(stellar contract invoke --network testnet --send yes \
    --source-account "$source" --id "$contract" -- "$@" 2>"$LOG")"; then
    echo "FAILED: $label" >&2
    cat "$LOG" >&2
    exit 1
  fi
  # Not just any hash in the log: events print the inspection hashes too.
  hash="$(sed -nE 's/.*Signing (fee bump )?transaction: ([0-9a-f]{64}).*/\2/p' "$LOG" | tail -1)"
  echo "| $label | [\`${hash:0:8}…\`](https://stellar.expert/explorer/testnet/tx/$hash) |"
}

read_only() {
  local contract="$1"
  shift
  stellar contract invoke --quiet --network testnet --source-account "$ADMIN" \
    --send no --id "$contract" -- "$@" 2>/dev/null | tr -d '"'
}

balance() { read_only "$TOKEN" balance --id "$1"; }

expect() {
  if [ "$2" != "$3" ]; then
    echo "MISMATCH $1: expected $3, got $2" >&2
    exit 1
  fi
  echo "ok  $1 = $2"
}

ENTRY="$(salted_hash entry)"
TERMS="$(cat <<JSON
{
  "landlord": "$LANDLORD_ADDRESS",
  "tenant": "$TENANT_ADDRESS",
  "resolver": "$RESOLVER_ADDRESS",
  "monthly_rent": "$((1500 * UNIT))",
  "deposit": "$((4500 * UNIT))",
  "end_date": $(($(date +%s) + 3600)),
  "windows": { "proposal": 180, "response": 180, "decision": 180 },
  "entry_inspection": "$ENTRY"
}
JSON
)"

echo "| Step | Transaction |"
echo "|---|---|"
send "Mint 4,500 test tBRL to the tenant" "$ADMIN" "$TOKEN" mint --to "$TENANT_ADDRESS" --amount $((4500 * UNIT))
TENANT_BEFORE="$(balance "$TENANT_ADDRESS")"
LANDLORD_BEFORE="$(balance "$LANDLORD_ADDRESS")"

send "Landlord creates the agreement" "$LANDLORD" "$ESCROW" create --terms "$TERMS"
ID="$RESULT"
send "Tenant signs the entry inspection and deposits" "$TENANT" "$ESCROW" accept --id "$ID" --entry_inspection "$ENTRY"
send "Landlord asks to end the lease" "$LANDLORD" "$ESCROW" request_end --id "$ID" --caller "$LANDLORD_ADDRESS"
send "Tenant agrees; the deposit leaves the vault" "$TENANT" "$ESCROW" request_end --id "$ID" --caller "$TENANT_ADDRESS"
send "Landlord records the exit inspection" "$LANDLORD" "$ESCROW" record_exit_inspection \
  --id "$ID" --caller "$LANDLORD_ADDRESS" --hash "$(salted_hash landlord-exit)"
send "Tenant records the exit inspection" "$TENANT" "$ESCROW" record_exit_inspection \
  --id "$ID" --caller "$TENANT_ADDRESS" --hash "$(salted_hash tenant-exit)"
send "Landlord claims 1,200 (painting) and 300 (faucet)" "$LANDLORD" "$ESCROW" propose --id "$ID" --claims "[
  {\"category\": 0, \"amount\": \"$((1200 * UNIT))\", \"evidence\": \"$(salted_hash painting)\"},
  {\"category\": 2, \"amount\": \"$((300 * UNIT))\", \"evidence\": \"$(salted_hash faucet)\"}
]"
send "Tenant accepts 200 and 300, with counter-evidence" "$TENANT" "$ESCROW" respond --id "$ID" --answers "[
  {\"accepted\": \"$((200 * UNIT))\", \"counter_evidence\": \"$(salted_hash counter)\"},
  {\"accepted\": \"$((300 * UNIT))\", \"counter_evidence\": null}
]"
send "Third party sets painting at 200" "$RESOLVER" "$ESCROW" decide --id "$ID" \
  --awarded "[\"$((200 * UNIT))\", \"$((300 * UNIT))\"]" --rationale "$(salted_hash reasons)"

YIELD="$(read_only "$ESCROW" get --id "$ID" | grep -oE 'yield_amount:[0-9]+' | cut -d: -f2)"
echo
echo "Agreement $ID, yield $YIELD (1 tBRL = $UNIT)"
expect "tenant received back" $(($(balance "$TENANT_ADDRESS") - TENANT_BEFORE + 4500 * UNIT)) $((4000 * UNIT + YIELD))
expect "landlord received" $(($(balance "$LANDLORD_ADDRESS") - LANDLORD_BEFORE)) $((500 * UNIT))
expect "still held" "$(read_only "$ESCROW" current_value --id "$ID")" 0
