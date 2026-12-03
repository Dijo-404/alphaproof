# HSP paid signal evidence

Status: NOT LIVE YET. No HSP payment has been made. The rows below stay empty until a real TESTNET payment is done.

Blocked on human steps: HSP allowlists the VM egress IP for `https://mcp-qa.hashkeymerchant.com/`, and the team funds and approves the payer burner wallet. Agents never approve tokens or fund wallets.

The `cart_mandate` shape sent by `keeper/src/hsp.ts` is checked against the live `create_order` input schema at call time. Any field the server does not list stops the call. It has not been checked against the live server yet.

| Item | Value | Label |
| --- | --- | --- |
| Seller endpoint | `<SIGNAL_URL>` | NOT LIVE YET |
| `flow_id` | `<flow_id>` | NOT LIVE YET |
| `payment_request_id` | `<payment_request_id>` | NOT LIVE YET |
| Price | 1 USD | NOT LIVE YET |
| HSP status and `attribution_verified` | `<payment-safe or payment-finalized>`, `<true>` | NOT LIVE YET |
| Payment tx (`payment.tx_signature`) | `<tx hash>` | NOT LIVE YET |
| PredictionLog id sold | `<id>` | NOT LIVE YET |
| Commit tx of that id | `<tx hash>` | NOT LIVE YET |
| `/verify` result | `<MATCH>` | NOT LIVE YET |

## Run

1. Seller on the VM: `cd keeper && npm run build && pm2 start pm2.config.cjs --only alphaproof-sell`. Needs `HSP_MERCHANT`, `HSP_PAY_TO` and `SIGNAL_PORT` in `keeper/.env`. Receipts go to `keeper/dist/receipts.jsonl`, which git ignores.
2. Buyer: `node --env-file=keeper/.env scripts/pay.mjs --seller <SIGNAL_URL>`. Needs `PAYER_KEY` (test burner) in env. It asks for a typed `yes` before signing and again before submitting.
3. Paste the buyer output fields into the table and check the id on `/verify`.
