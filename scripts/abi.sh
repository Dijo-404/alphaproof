#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/contracts"

write_abi() {
    local name="$1"
    local dest="$2"
    local tmp
    tmp="$(mktemp)"
    forge inspect "$name" abi --json | jq . > "$tmp"
    mv "$tmp" "$dest"
}

write_abi PredictionLog "$root/abi/PredictionLog.json"
write_abi AgentVault "$root/abi/AgentVault.json"
