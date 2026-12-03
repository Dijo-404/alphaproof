# HSP paid signals (Track 2)

Status: LIVE (TESTNET). The first paid order settled on 3 Dec at 11:53 IST: 1.0004 USDC on Base Sepolia ([payment tx](https://sepolia.basescan.org/tx/0xd2303bb2eff59a9bace86ad833e5f232593a0bd3b097d7500ef7dee74ed10eee)), `payment-safe` with `attribution_verified: true`, and the receipt returned call 124, whose reveal later matched its committed hash ([commit tx](https://testnet-explorer.hskchain.net/tx/0xfa8d3ec8c4cfaba3763e74254a0692c4ce74e13ee3b721fa0eec91056dcf2ff2) on HSK testnet). Details: [evidence/hsp.md](../evidence/hsp.md).

Another agent pays 1 USD through HSP Agentic Payment (HashKey Settlement Platform) and gets the id of the call AlphaProof has already committed to `PredictionLog`. The call is on chain before the buyer receives it and before its outcome is known, so the buyer checks it on `/verify` instead of trusting the seller. The page at `/signals` shows the same flow.

HSP runs an MCP server at `https://mcp-qa.hashkeymerchant.com/` (Streamable HTTP) with these tools: `get_chain_config`, `create_order`, `get_order`, `prepare_payment`, `finalize_payment`, `estimate_fee`, `submit_payment`, `query_payment`. The client lists the tools at start and stops if one is missing. It reads the live input schemas and never invents fields.

## Flow

1. The buyer calls the seller: `POST <seller>/signal/order`.
2. The seller (`keeper/src/sell.ts`) calls `create_order` with `merchant_name` from `HSP_MERCHANT`, `pay_to` from `HSP_PAY_TO`, a 1 USD `CartMandate` (`contents.payment_request.details.total`, currency USD) and one x402 method (`supported_methods: "https://www.x402.org/"`, `x402Version: 2`, and `network`, `chain_id`, `contract_address` and `coin` of the USDC that `get_chain_config` lists for `HSP_CHAIN_ID`). It returns `flow_id`, `payment_request_id` and `payment_url`.
3. The buyer (`scripts/pay.mjs`) calls `prepare_payment`. It returns `eip712`, `cart_hash`, `token_total_raw`, `quote_expires_at`, `payment_payload` and `payment_mandate_contents`. A quote is valid for 5 minutes. On expiry or error `30043` the buyer asks for a new quote. It never creates a second order after a timeout.
4. The buyer signs the `eip712` data with its own key and calls `finalize_payment(signature, payment_payload, payment_mandate_contents, cart_hash)`. That returns `payment_mandate_json`.
5. The buyer calls `submit_payment(payment_mandate_json)`. `payment.tx_signature` is the payment tx hash.
6. The buyer polls `query_payment` every 15 s. Status moves through `payment-submitted`, `payment-verified`, `payment-processing`, `payment-included`, then `payment-safe` and `payment-finalized`. It stops on `payment-failed` or `timeout`.
7. The buyer calls `GET <seller>/signal/<flow_id>`. The seller calls `query_payment` with `expected_merchant_name`. Only on `payment-safe` or `payment-finalized` with `attribution_verified: true` does it return the latest committed prediction id, direction, `pBps`, commit tx and the `/verify` URL. It stores each receipt in a git-ignored JSONL file.
8. The buyer opens `/verify` and finds that id. The commit block comes before the receipt and before the horizon ends, so the call cannot be changed after the buyer sees it or after the outcome is known. The seller returns the latest call at receipt time, so that call can be committed after the payment: in the first paid order, call 124 was committed 17 s after the payment block.

## Human steps

An agent cannot do these. They need accounts, keys or funds.

1. **IP allowlist.** HSP only answers allowlisted IPs. Send HSP the egress IP of the VM that runs the seller and of the machine that runs `pay.mjs`. Calls from any other IP fail.
2. **Merchant and payer.** HSP needs no merchant account or keys. `HSP_MERCHANT` is the team name and `HSP_PAY_TO` is an address you control. The payer is a separate burner wallet whose key goes in `PAYER_KEY`; it must not be the `HSP_PAY_TO` address.
3. **Approvals.** The seller picks the USDC that `get_chain_config` lists for `HSP_CHAIN_ID` (133 by default, 84532 on the VM). Both pay by EIP-3009 and need no approval. A Permit2 token would need a manual approval of its `permit2_spender`. `pay.mjs` never sends approvals.
4. **Funding.** Fund the payer wallet with the USDC that `get_chain_config` lists for `HSP_CHAIN_ID`: `0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6` on HSK testnet (133), or Circle faucet USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e` on Base Sepolia (84532). HSP relays the EIP-3009 transfer, so the payer needs no gas. `pay.mjs` never funds anything.
5. **News gate on the VM.** Put `FIRECRAWL_API_KEY` and `NEWS_GATE=../model/data/news.json` in `keeper/.env`. Run `python3 -m venv model/.venv && model/.venv/bin/pip install -r model/requirements.txt` (this installs `laya`; the model downloads about 808 MB on first run). Then `cd keeper && pm2 start pm2.config.cjs && pm2 save`.

## Environment

Keys live only in local `.env` files, which git ignores. Never paste them into logs or issues.

| Variable | Where | What |
| --- | --- | --- |
| `HSP_MERCHANT` | keeper (seller) | Merchant name registered with HSP; also the `expected_merchant_name` for `query_payment` |
| `HSP_PAY_TO` | keeper (seller) | Address that receives the payment |
| `HSP_CHAIN_ID` | keeper (seller and buyer) | Chain of the payment token from `get_chain_config`; default 133 (HSK testnet). The VM uses 84532 (Base Sepolia) because the Circle faucet funds that USDC |
| `SIGNAL_PORT`, `SIGNAL_HOST` | keeper (seller) | Port (default 8787) and bind address (default 127.0.0.1). Set `SIGNAL_HOST` only when buyers reach the seller directly, not through a proxy on the same host |
| `PAYER_KEY` | `scripts/pay.mjs` (buyer) | Private key that signs the EIP-712 mandate |
| `MAX_PAY_RAW`, `MAX_PAY_RAW_PER_DAY` | `scripts/pay.mjs` (buyer) | Required caps in token base units, per payment and per UTC day |
| `PAY_TO_ALLOW` | `scripts/pay.mjs` (buyer) | Required comma list of addresses a `pay_to` or permit2 spender may be |
| `NEXT_PUBLIC_SIGNAL_URL` | web | Public seller URL shown on `/signals`; unset shows NOT LIVE YET |
| `FIRECRAWL_API_KEY` | model (news gate) | Firecrawl search key |
| `NEWS_OUT`, `NEWS_EVERY_MIN` | model (news gate) | Gate JSON path (under pm2 it defaults to `NEWS_GATE`, so both sides use one file) and loop interval in minutes (default 30) |
| `NEWS_GATE` | keeper | Path to the gate JSON; unset leaves the keeper unchanged |

The full lists are in the `.env.example` files.

## Run pay.mjs

```bash
node scripts/pay.mjs --help
```

1. Put `PAYER_KEY` in a local `.env` and run from an allowlisted IP.
2. The script asks the seller for an order, then calls `prepare_payment` and prints `pay_to`, the payer address and `token_total_raw`. Type `yes` to sign.
3. After `finalize_payment` it prints the same fields again. Type `yes` to submit. Anything else stops the run.
4. It polls `query_payment` every 15 s and prints the status and the payment tx hash.
5. Once the status is `payment-safe` or `payment-finalized`, it fetches the receipt and prints the call id and the `/verify` URL.

The script never approves by itself, never sends token approvals and never funds a wallet.

## News gate (reason 4)

`model/news.py` asks Firecrawl for the last day of HashKey Chain news. Laya (`convaiinnovations/laya`, Apache-2.0), an open decision model, reads the headlines and answers two questions: the regime (`calm`, `risk_off`, `risk_on`) and whether a major negative event happened. Its probabilities ship over-confident, so we label them UNCALIBRATED. A risk event is `risk_off` at 0.6 or more, or a major negative event at 0.7 or more. On any Firecrawl or Laya error the gate writes `risk_event: false`, so a broken gate never adds a skip.

When `NEWS_GATE` points at a fresh gate file with `risk_event: true`, the keeper calls `abstain(featuresHash, 4)` for every direction. `featuresHash` is `keccak256` of the raw gate file bytes, so anyone holding the file can check it. `/signals` and `/dashboard` count these abstentions from chain events (LIVE (TESTNET)).
