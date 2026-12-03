# HSP paid signal evidence

Status: LIVE (TESTNET). The first paid order settled on 3 Dec 2026. The prediction is on HSK testnet (chain 133). The payment is on Base Sepolia (chain 84532), because HSP lists Circle's test USDC there and the Circle faucet funds it.

| Item | Value | Label |
| --- | --- | --- |
| Seller endpoint | `http://127.0.0.1:8787` on the allowlisted VM (not public) | TESTNET |
| Merchant | `Dijo S Benelen` | TESTNET |
| `flow_id` | `d7d548b5-442c-4f89-a324-0e5b8cbbe583` | TESTNET |
| `payment_request_id` | `PAY-2744ea3f-e44d-4a9c-b4f3-566e789977df` | TESTNET |
| Price | 1 USD, quoted as `token_total_raw` 1000400 (1.0004 USDC) | TESTNET |
| Token | USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e` on Base Sepolia, EIP-3009 | TESTNET |
| Payer, `pay_to` | `0x602d0552e6Ec13F0b8E9eB6d154E37b70cD11F54` (burner), `0x45F6bdCf01Ab8c4A31172ACE70eb790ABF5c11D5` | TESTNET |
| HSP status and `attribution_verified` | `payment-safe`, `true` | TESTNET |
| Payment tx (`payment.tx_signature`) | [`0xd2303bb2…10eee`](https://sepolia.basescan.org/tx/0xd2303bb2eff59a9bace86ad833e5f232593a0bd3b097d7500ef7dee74ed10eee), block 66785581, 06:23:05 UTC. One USDC `Transfer` of 1000400 from the payer to `pay_to`, relayed by HSP `0x85Afd346143690AFbEc392524A8bae1e9ea8f500` | TESTNET |
| PredictionLog id sold | 124, DOWN, `pBps` 500, horizon 1800 s | TESTNET |
| Commit tx of that id | [`0xfa8d3ec8…f2ff2`](https://testnet-explorer.hskchain.net/tx/0xfa8d3ec8c4cfaba3763e74254a0692c4ce74e13ee3b721fa0eec91056dcf2ff2), block 36546173, 06:23:22 UTC | TESTNET |
| `/verify` result | MATCH. Id 124 resolved as a miss (Brier 250000, recomputed by `scripts/verify.mjs`) and was [revealed](https://testnet-explorer.hskchain.net/tx/0x21e3a59c870f4905c83729d81af9f9f04433223130d5c61c556990bbed36c1a3) in block 36547105 (06:54:26 UTC); `keccak256` of the revealed model hash, features hash and nonce equals the committed `predHash` `0xb1f2efa3…7a8d`. Full log check from the deploy block: 139 committed, 133 resolved, totals MATCH | TESTNET |

The seller returns the latest committed call at receipt time. Here that call was committed 17 s after the payment block, so the order bought a call that was on chain before the buyer saw it, not one that was public before the payment.

## Run

1. Seller on the VM: `cd keeper && npm run build && pm2 start pm2.config.cjs --only alphaproof-sell`. Needs `HSP_MERCHANT`, `HSP_PAY_TO`, `HSP_CHAIN_ID` and `SIGNAL_PORT` in `keeper/.env`. Receipts go to `keeper/dist/receipts.jsonl`, which git ignores.
2. Buyer on the same allowlisted host: `node --env-file=keeper/.env scripts/pay.mjs --seller http://127.0.0.1:8787`. Needs `PAYER_KEY` (test burner), `MAX_PAY_RAW`, `MAX_PAY_RAW_PER_DAY` and `PAY_TO_ALLOW`. It asks for `yes` before signing and again before submitting; in the first run both answers were piped by the operator.
