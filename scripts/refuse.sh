#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"

: "${VAULT_ADDRESS:?VAULT_ADDRESS}"
: "${PRED_ID:?PRED_ID}"
: "${HSK_MAINNET_RPC:?HSK_MAINNET_RPC}"
: "${KEEPER_PRIVATE_KEY:?KEEPER_PRIVATE_KEY}"

set +e
out="$(
    cast send "$VAULT_ADDRESS" "buy(uint256,uint256)" "$PRED_ID" 50000000 \
        --gas-limit 400000 \
        --rpc-url "$HSK_MAINNET_RPC" \
        --private-key "$KEEPER_PRIVATE_KEY" \
        --json 2>&1
)"
set -e

hash="$(printf '%s\n' "$out" | jq -r '.transactionHash // empty' 2>/dev/null || true)"
if [[ -z "$hash" || "$hash" == "null" ]]; then
    printf '%s\n' "$out" >&2
    exit 1
fi

printf '%s\n' "$hash"
mkdir -p "$root/evidence"
printf '%s\n' "$hash" >> "$root/evidence/refusal.txt"
