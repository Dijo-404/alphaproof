#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/contracts"

: "${LOG_ADDRESS:?LOG_ADDRESS}"
: "${VAULT_ADDRESS:?VAULT_ADDRESS}"
: "${POOL_ADDRESS:?POOL_ADDRESS}"
: "${OWNER_ADDRESS:?OWNER_ADDRESS}"
: "${KEEPER_ADDRESS:?KEEPER_ADDRESS}"

chain_id="${CHAIN_ID:-177}"
verifier_url="${BLOCKSCOUT_URL:-https://hashkey.blockscout.com/api/}"
failed=0

log_args="$(cast abi-encode "constructor(address,address)" "$POOL_ADDRESS" "$OWNER_ADDRESS")"
if ! forge verify-contract "$LOG_ADDRESS" src/PredictionLog.sol:PredictionLog \
    --chain-id "$chain_id" \
    --verifier blockscout \
    --verifier-url "$verifier_url" \
    --constructor-args "$log_args"
then
    echo "forge flatten src/PredictionLog.sol"
    failed=1
fi

vault_args="$(
    cast abi-encode "constructor(address,address,address,address,address,address,address,uint128,uint16,uint16)" \
        "$OWNER_ADDRESS" \
        "$KEEPER_ADDRESS" \
        "$LOG_ADDRESS" \
        0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3 \
        "$POOL_ADDRESS" \
        0xB210D2120d57b758EE163cFfb43e73728c471Cf1 \
        0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029 \
        10000000 \
        100 \
        50
)"
if ! forge verify-contract "$VAULT_ADDRESS" src/AgentVault.sol:AgentVault \
    --chain-id "$chain_id" \
    --verifier blockscout \
    --verifier-url "$verifier_url" \
    --constructor-args "$vault_args"
then
    echo "forge flatten src/AgentVault.sol"
    failed=1
fi

exit "$failed"
