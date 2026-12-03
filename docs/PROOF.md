# Proof

Every claim we make about AlphaProof links to evidence here. Add a row when something happens, with the time in IST and a link anyone can open. A row without a link is not evidence.

Labels:

| Label | Meaning |
| --- | --- |
| LIVE | On HSK mainnet (chain 177) now; the link opens the transaction, contract or page |
| LIVE (TESTNET) | Running now on HSK testnet (chain 133); the link opens the transaction, contract or page |
| BACKTEST | Result on past data: base rates from `model/rates.py`, walk-forward from `docs/BACKTEST.md` |
| BASELINE | Output of the v0 rule, not the ML model |
| SIMULATED | Dry run, simulation or synthetic data; nothing sent on chain |
| NOT LIVE YET | Built or planned, not running on mainnet |
| TESTNET | On HSK testnet (chain 133); used because gate G2 fell back to testnet |

## Evidence

All rows below run on HSK testnet, chain 133, explorer `testnet-explorer.hskchain.net`, except the HSP payment at 11:53 Dec 3, which settled on Base Sepolia (chain 84532). Gate G2 fell back to testnet, so nothing here is on mainnet.

| Time (IST) | What | Link | Label |
| --- | --- | --- | --- |
| 22:48 Dec 2 | `PredictionLog` deployed at `0x1c9605058078c35515c9CB0627C4Ca985b78c2Db`, block 36522621 | [tx](https://testnet-explorer.hskchain.net/tx/0x9f95012eef2bc75420e49063fc143baf13b57faf5808ec7128f088a338978441) · [address](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) | TESTNET |
| 22:48 Dec 2 | `PredictionLog` source verified (full match) | [code](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db?tab=contract) | TESTNET |
| 22:30 Dec 2 | H 1800 and K 10 frozen at G1, fallback (see `docs/decisions.md`) | [67f134f](https://github.com/Dijo-404/alphaproof/commit/67f134f6ff779a5b99284856d44e1066da9591de) | BACKTEST |
| — | Keeper dry run, `DRY_RUN=1` | none: the dry-run output was not saved to a public log | NOT LIVE YET |
| 22:52 Dec 2 | First abstention, reason 3 (features unavailable) | [tx](https://testnet-explorer.hskchain.net/tx/0x76eb1d80538e62aa3b24cbaf4d7927ec50b18f594e9de4b69e05d0fa97609025) | TESTNET |
| 23:53 Dec 2 | First commit, prediction id 0, model v0 (BASELINE), UP, pBps 1010, H 1800, K 10 | [tx](https://testnet-explorer.hskchain.net/tx/0x3c508074548bbc9ae19ceabb48300a70f3db97276336082c531ab8ea133458ef) | TESTNET |
| 00:24 Dec 3 | First `resolve`, prediction id 0, MISS, brier1e8 1020100 | [tx](https://testnet-explorer.hskchain.net/tx/0x5bd20d2c92597f9b94c48a2662fdf0a8ae284e77a8b6933d9af770c04f6cf1b7) | TESTNET |
| 22:30 Dec 2 | Walk-forward backtest: NO EDGE shown for UP and DOWN, model hash `0x65a49ea59def677789feb26ff896e5490d2449359db5f45b29b512d2b21e987f` | [de46d6e](https://github.com/Dijo-404/alphaproof/commit/de46d6e819f90642460d7bc6b9d52e4826aea1a3) | BACKTEST |
| 22:48 Dec 2 | `AgentVault` deployed at `0x49087E949F67ab608B7D07bA604d2848A9dBc2e2`, block 36522624, funded with 30 mock tUSDT | [tx](https://testnet-explorer.hskchain.net/tx/0xe4b7c2db407d3ad33dcd275c1b925d29fb462ea9dcb4dfb2b95a44edf9511449) · [fund tx](https://testnet-explorer.hskchain.net/tx/0xed40254b35009bbca85ff621ffa61a7569d01859a3ae418cc3920318cd85ae9d) | TESTNET |
| 22:48 Dec 2 | `AgentVault` source verified (partial match: flattened source, comments stripped) | [code](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2?tab=contract) | TESTNET |
| 01:08 Dec 3 | Buy refused by the vault: `buy(11, 50000000)` (50 tUSDT) from the keeper address reverted with `OverTradeCap()`, block 36526813. The 5 tUSDT trade size is checked before the 10 tUSDT hard cap. Sent with `scripts/refuse.sh` against the testnet RPC; hash in `evidence/refusal.txt` | [tx](https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404) | TESTNET |
| 00:53 Dec 3 | Keeper log: `TESTNET SHORT_HISTORY buy refused (simulation) PredBelowMinP predId 8`. The keeper simulates `buy` before sending and sends nothing when the vault would revert | none: the line is in `pm2 logs` on the keeper VM, not public | SIMULATED |
| — | Real swaps through the vault | 24 `TradeExecuted` and 12 `PositionClosed` events on the TESTNET [vault](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2), unchanged from 10:00 to 19:16 IST 3 Dec (block 36559468), first [tx](https://testnet-explorer.hskchain.net/tx/0x239404e9496becf1fa4e4013ea99d8e51f84dbd68eb94810246f768ab308663d); the mainnet vault is not deployed | LIVE (TESTNET) |
| 22:31 Dec 2 | Keeper runs `MODEL=v0` (BASELINE); v1 stays off after NO EDGE | [45a17cb](https://github.com/Dijo-404/alphaproof/commit/45a17cbce8ebdfb77cadc6ed764ba1fac5809a64) | TESTNET |
| 00:13 Dec 3 | Web app deployed on Vercel, reading chain 133 | [alphaproof.vercel.app](https://alphaproof.vercel.app) | TESTNET |
| 04:30–04:40 Dec 3 | `/verify` on the live site shows MATCH at block 36533152: "All 38 resolved scores recompute to the same totals", deep TWAP check 10 of 10 pass. `node scripts/verify.mjs` against `https://testnet.hsk.xyz` also prints MATCH | [screenshot](https://github.com/Dijo-404/alphaproof/blob/main/evidence/verify-match.png) · [/verify](https://alphaproof.vercel.app/verify) | TESTNET |
| 04:30–04:40 Dec 3 | Count update from `scoreboard()` at block 36533152: 44 commits, 15 abstentions, 38 resolved, 0 void, 0 hits, sumBrier1e8 135653387, mean Brier 0.0357 over 38 (small sample, not evidence of skill) | [read contract](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db?tab=read_contract) | TESTNET |
| 09:43 Dec 3 | Keeper updated on the VM to the safety layer build (#40) and the reveal pass (#46). It revealed calls 0 to 40 in its first minutes; every `reveal` matched its committed hash, first [tx](https://testnet-explorer.hskchain.net/tx/0xcbe41609632e1d462fca8fcb665f831da37461bc83675b5992408d7b562c1091) | [`keeper/src/reveal.ts`](../keeper/src/reveal.ts) | TESTNET |
| 09:53–10:00 Dec 3 | News gate on the VM: `alphaproof-news` runs Firecrawl every 30 min and writes the gate file; the keeper logs `GATE regime none risk_event false` each cycle (no HashKey news in the last day, so Laya was not called). Laya smoke test on the same VM: regime calm, calm 0.65, risk-off 0.22, risk-on 0.13 (UNCALIBRATED), 188 s on CPU | none: the lines are in `pm2 logs` on the VM | TESTNET |
| 10:00 Dec 3 | `scoreboard()`: 101 commits, 15 abstentions, 94 resolved, 0 void, 0 hits, mean Brier 0.0731; 94 reveals, every one matched its committed hash (small sample, not evidence of skill) | [`PredictionLog`](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) | LIVE (TESTNET) |
| 11:25 Dec 3 | HSP seller on the VM creates a 1 USD x402 order through the live HSP MCP: merchant `Dijo S Benelen`, HSK testnet (chain 133) USDC by EIP-3009, flow `e6048c6e-056b-4d13-968e-e2b79ea7c989`. Creating an order moves no money; no order was paid yet (superseded by the 11:53 row) | none: the order is in the seller receipts on the VM | TESTNET |
| 11:53 Dec 3 | First HSP paid order: 1.0004 USDC from a burner to `0x45F6…11D5` on Base Sepolia (HSP lists Circle's test USDC there), `payment-safe` with `attribution_verified: true`, flow `d7d548b5-442c-4f89-a324-0e5b8cbbe583`. The receipt returned call 124, committed on HSK testnet 17 s after the payment block. Call 124 later resolved (miss) and its [reveal](https://testnet-explorer.hskchain.net/tx/0x21e3a59c870f4905c83729d81af9f9f04433223130d5c61c556990bbed36c1a3) matched the committed hash | [payment tx](https://sepolia.basescan.org/tx/0xd2303bb2eff59a9bace86ad833e5f232593a0bd3b097d7500ef7dee74ed10eee), [commit tx](https://testnet-explorer.hskchain.net/tx/0xfa8d3ec8c4cfaba3763e74254a0692c4ce74e13ee3b721fa0eec91056dcf2ff2), [evidence/hsp.md](../evidence/hsp.md) | TESTNET |
| 19:16 Dec 3 | `scoreboard()` at block 36559468: 207 commits, 21 abstentions, 201 resolved, 0 void, 0 hits, sumBrier1e8 1782382954, mean Brier 0.0887; 201 reveals, every one matched its committed hash (small sample, not evidence of skill) | [`PredictionLog`](https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db) | LIVE (TESTNET) |
| 19:54 Dec 3 | `AgentVault` read at block time 1796307898: `tradesToday` 6 = `maxTradesPerDay` 6, `lastTradeAt` 09:13 IST, no open position; a simulated `buy` from the keeper reverts `0x2ca87ca5` = `TooManyTrades()`. The daily cap, not a fault, explains no new swap since then; the count resets at 00:00 UTC | [`AgentVault`](https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2) | LIVE (TESTNET) |
| — | `PredictionLog` and `AgentVault` deployed on mainnet (chain 177) | none: burner addresses hold 0 HSK on chain 177 | NOT LIVE YET |

## Mainnet status

NOT LIVE YET. The burner deployer and keeper addresses on HSK mainnet (chain 177) hold 0 HSK, so mainnet gates G2 (`PredictionLog`) and G4 (`AgentVault`, mainnet refusal tx, real swap) wait on funding. The TESTNET refusal tx and `/verify` MATCH above are the rehearsal of those gates. Funding is issue #20, a human task.
