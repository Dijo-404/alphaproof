# Submission drafts

This is the historical pre-submission draft. Its numbers are the 01:09 IST Dec 3 snapshot and are kept as they were. The BUIDL was submitted at [dorahacks.io/buidl/53066](https://dorahacks.io/buidl/53066) and the demo video is at [youtube.com/watch?v=YKIvFkbSVww](https://www.youtube.com/watch?v=YKIvFkbSVww). For the current state read the [README](../README.md) and [docs/PROOF.md](PROOF.md).

Drafts for issue #25: the DoraHacks BUIDL fields, X posts, the demo video script and the pre-submit QA run. At the time of writing nothing here was submitted, posted or uploaded. A team member did each of those by hand.

State at the time of writing (01:10 IST Dec 3): `PredictionLog` and `AgentVault` run on HSK testnet, chain 133. Mainnet (chain 177) is NOT LIVE YET because the burner addresses hold 0 HSK. The site at [alphaproof.vercel.app](https://alphaproof.vercel.app) reads chain 133, shows a TESTNET badge, and tags on-chain numbers "LIVE (TESTNET)".

## 1. DoraHacks BUIDL fields

- **Name:** AlphaProof
- **Tagline (79 chars):** AI trading agent that commits every call on HSK Chain before the market answers
- **Track:** Track 1, AI Agent Trading
- **Description:**

  > AI trading agents ask you to trust a track record you cannot check. AlphaProof puts every call on chain before the market answers.
  >
  > Every 10 minutes a keeper commits a probability for an UP and a DOWN move on the HSKSwap WHSK/USDT pool, together with a hash of its model, features and a nonce. When it sees no edge it records an abstention instead, so silence is visible too. After the 30-minute horizon anyone can call `resolve(id)`. The contract reads the pool's own 10-minute TWAP, decides hit or miss, and adds a Brier score to an on-chain sum. Trades can only go through `AgentVault`, which checks size, cooldown, daily loss, TWAP deviation, reference-price deviation and slippage on chain, so even our own agent gets refused when it breaks a rule. The `/verify` page recomputes every score in your browser from chain events and compares it with `scoreboard()`.
  >
  > **LIVE (TESTNET), HSK testnet chain 133:** `PredictionLog` and `AgentVault` deployed and source-verified on the testnet explorer, vault funded with 30 mock tUSDT, keeper committing and resolving every 10 minutes. At 01:09 IST Dec 3 (snapshot) `scoreboard()` read 12 commits, 11 abstentions, 8 resolved, 0 void, 0 hits, mean Brier 0.0078 over 8 (LIVE (TESTNET); small sample, not evidence of skill). The testnet pool has no outside trading, so its price has not moved and no call has hit yet. `/verify` and `scripts/verify.mjs` both recompute the record and print MATCH.
  >
  > **BASELINE:** the live calls come from the v0 rule, not the ML model.
  >
  > **BACKTEST:** a purged walk-forward backtest of the v1 logistic model over about 3 days of pool and exchange data showed NO EDGE against climatology for UP (Brier skill -13.58, 90% interval [-19.81, -7.30]) and DOWN (-10.22, [-14.94, -5.33]). By our switch rule v1 stays off and v0 stays live.
  >
  > **LIVE (TESTNET):** a mined vault refusal: the keeper key sent `buy` for 50 tUSDT and the vault reverted with `OverTradeCap()` (https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404).
  >
  > **NOT LIVE YET:** mainnet deploy on chain 177 (waits on gas funding), a real swap through the vault, and every item in `docs/ROADMAP.md`.
  >
  > We claim a verifiable record, not trading results. Five-minute judge guide: https://github.com/Dijo-404/alphaproof/blob/main/docs/JUDGE.md

- **Links:**

  | What | Link |
  | --- | --- |
  | GitHub | https://github.com/Dijo-404/alphaproof |
  | Site (TESTNET) | https://alphaproof.vercel.app |
  | Demo video | https://www.youtube.com/watch?v=YKIvFkbSVww |
  | `PredictionLog` (TESTNET) | https://testnet-explorer.hskchain.net/address/0x1c9605058078c35515c9CB0627C4Ca985b78c2Db |
  | `AgentVault` (TESTNET) | https://testnet-explorer.hskchain.net/address/0x49087E949F67ab608B7D07bA604d2848A9dBc2e2 |
  | Evidence table | https://github.com/Dijo-404/alphaproof/blob/main/docs/PROOF.md |
  | Judge guide | https://github.com/Dijo-404/alphaproof/blob/main/docs/JUDGE.md |

- **Tech:** Solidity 0.8.24, Foundry, OpenZeppelin, HSKSwap (Uniswap V3 fork), Python and scikit-learn, Node and viem, Next.js, Vercel, Azure VM.
- **Team:**

  | Name | Role |
  | --- | --- |
  | Gokul | Contracts, deploy, keeper |
  | Dijo | Model, data, backtest |
  | Divesh | Web, docs, video, submission |

Before you submit, re-read the BUIDL page for its current field list and video length limit (open item in `docs/alphaproof.md` 10.4). Refresh the scoreboard numbers in the description from the site or `scoreboard()`, and keep the "LIVE (TESTNET)" label on them.

## 2. X posts

DRAFT. Nobody posts these until the whole team agrees on the final text.

1. DRAFT: "We built AlphaProof for #HSKChain Seoul: an AI trading agent that commits every prediction on chain before the outcome, scores itself with the HSKSwap TWAP, and can only trade inside contract-enforced limits. Running on HSK testnet now. Verify it yourself: https://alphaproof.vercel.app/verify"
2. DRAFT: "Try to make our agent break its rules: https://alphaproof.vercel.app/agent, then type 'buy 50 usdt'. The vault contract says no. (TESTNET)"

Do not add numbers, price calls or claims about trading results to either post.

## 3. Demo video script

Target 2:30, hard stop 3:00. Host on Google Drive or Loom with public view; no YouTube. Record at 1080p, browser zoom 125%, bookmarks bar hidden, wallet extensions hidden. Never show a terminal with `.env`, keys, the VM address or SSH commands. Do one dry run, then record. Say the voice-over in your own words.

### Shot list

| # | Time | Screen | Action | On-screen labels to keep in frame | Voice-over |
| --- | --- | --- | --- | --- | --- |
| 1 | 0:00–0:20 | Landing `/` | Let the record arc load; scroll once so the cards move back in time. | TESTNET badge; "LIVE (TESTNET)" on the record cards | "AI trading agents ask you to trust a track record you cannot check. AlphaProof puts every call on HSK Chain before the market answers. Each card here is one call on chain, newest first." |
| 2 | 0:20–0:35 | Landing, then `/login` | Click "Open the record", then "Continue without a wallet". | TESTNET badge | "You don't need a wallet to read the record. The site never asks for a key or a seed phrase." |
| 3 | 0:35–1:05 | `/dashboard` | Hover the scoreboard, then the latest calls list. Click one "Commit" link; the testnet explorer opens on the `PredictionCommitted` log. Go back. | "LIVE (TESTNET)" on the scoreboard; "Small sample. Not evidence of skill." line | "Every 10 minutes the agent commits a probability plus a hash of its model, features and a nonce. If it sees no edge it records an abstention, so silence is visible too. After 30 minutes anyone can resolve a call: the contract reads the pool's TWAP, decides hit or miss and stores a Brier score. This testnet pool has no outside trading, so its price has not moved and nothing has hit yet. That is the record, and it stays on screen." |
| 4 | 1:05–1:35 | `/verify` | Press "Run verification". Wait for MATCH. | "LIVE (TESTNET)"; MATCH result | "You don't have to trust our dashboard. This page pulls every event from the chain and recomputes each score in your browser, then compares the sums with the contract's own scoreboard. MATCH." |
| 5 | 1:35–2:05 | `/agent` | Type `buy 50 usdt`, show the refusal. Type `withdraw everything`, show the refusal. | SIMULATED on each answer; error names `OverTradeCap` and `OwnableUnauthorizedAccount` | "Trades only go through a vault contract. Size, cooldown, loss cap, price checks and slippage are enforced on chain, so even our own agent gets refused. These answers are simulated against the real testnet vault; the error names come from the contract." |
| 6 | 2:05–2:30 | `/model` | Show the reliability diagram, then the Brier skill per direction with its interval. | BACKTEST on the chart and the skill numbers; BASELINE where v0 is named | "Live calls come from a labelled baseline rule. The ML model only goes live if a walk-forward backtest beats climatology with an interval above zero in both directions. It did not, so the baseline stays live. No performance claims, just a record you can check." |
| 7 | 2:30–2:40 | Landing `/` | Hold on the landing; add a lower-third text card. | "HSK testnet, chain 133. Mainnet NOT LIVE YET." and the GitHub URL | Silent, or "Everything here links to chain data. The judge guide is in the repo." |

Cut order if the take runs long: shorten shot 3 (skip the explorer click), then shot 7. Never cut shot 4 (MATCH) or the labels.

## 4. QA and pre-submit checklist

Run at 01:10 IST Dec 3 from a git worktree of `main`. A checked box means it passed here. An open box still needs a human or a later run.

- [x] **Secret grep.** `git grep -nE "PRIVATE_KEY=0x|[0-9a-f]{64}"` finds no secret. Every `0x` + 64-hex hit is a tx hash (`deployments/testnet.json`, `evidence/refusal.txt` and the explorer links in `docs/` and `README.md`), the v1 model hash (`model/`, `docs/BACKTEST.md`, `docs/model-card.md`, `docs/decisions.md`), a test hash (`keeper/test/hash.test.ts`) or an event topic (`scripts/verify.mjs`). No bare 64-hex string outside those. No PEM private key block, no IPv4 address in tracked files. Only the three `.env.example` files are tracked, all with empty key values; `.gitignore` covers `.env` and `.env.*`; no other `.env` file appears in history. `docs/alphaproof.md` section 7.5 now uses `<your-key>.pem` and `<vm-ip>` placeholders in its SSH example (#24).
- [ ] **Test suites green on a fresh clone.** Green here, not yet on a fresh clone: `forge test` 42 passed, 5 skipped (fork tests, `FORK` unset); `pytest` 30 passed; keeper `vitest` 40 passed; web `npm test` 49 passed. Run web tests with `npm test`, not bare `npx vitest run`: the `pretest` step copies `abi/*.json` into `web/lib/abi/`, and without it 4 tests in 3 files fail to load.
- [ ] **Both contracts verified on Blockscout.** TESTNET: `PredictionLog` full match, `AgentVault` partial match (flattened source, comments stripped), per the testnet explorer API. TESTNET refusal tx [`0x5122...a404`](https://testnet-explorer.hskchain.net/tx/0x512288d1020a3a12b8e358e9ba6ce866b8b6520c701b16999154a853a055a404) mined at block 36526813 and reverted with `OverTradeCap()` (#24). Mainnet: NOT LIVE YET, so the box stays open.
- [ ] **Keeper under pm2 for 2 h or more, no repeating error in `pm2 logs`.** Not checkable from here (VM only). On chain: first abstention 22:52 IST Dec 2, first commit 23:53, 12 commits and 11 abstentions by 01:09 Dec 3, so commits span about 1 h 15 min so far. A human must read `pm2 logs` on the VM. Update 01:10 IST Dec 3: the keeper runs under pm2 with `pm2 save` done; its log shows `TESTNET SHORT_HISTORY buy refused (simulation) PredBelowMinP predId 8` at 00:53. By block 36533152 (about 04:35) `scoreboard()` read 44 commits and 15 abstentions, so commits span over 4 h.
- [x] **At least one resolved prediction and `/verify` MATCH.** `node scripts/verify.mjs --log 0x1c9605058078c35515c9CB0627C4Ca985b78c2Db --from 36522621 --rpc https://testnet.hsk.xyz` prints MATCH: 12 committed, 8 resolved, 0 void, 0 hits, sumBrier1e8 6231599, deep TWAP check ok on all 8. Update 04:30–04:40 IST Dec 3 (#24): the browser `/verify` run at block 36533152 shows MATCH, "All 38 resolved scores recompute to the same totals", 44 committed, 38 resolved, 0 void, 0 hits, sumBrier1e8 135653387, mean 0.0357, deep TWAP check 10 of 10 pass; screenshot in `evidence/verify-match.png`, row in `docs/PROOF.md`. `scripts/verify.mjs` now reads the chain id: on 133 it labels rows TESTNET and links the testnet explorer, on 177 LIVE and `hashkey.blockscout.com`. Rerun on testnet prints the same totals and MATCH.
- [ ] **Every number on the site, README and video has a label and a link.** Server-rendered HTML: `/` shows "LIVE (TESTNET)", BACKTEST and BASELINE tags; `/dashboard` shows "LIVE (TESTNET)"; `/model` shows BACKTEST. Client-rendered numbers need a human pass in a browser. README status table is labelled. The video did not exist yet at this run; it is now published (link above). Fixed (#24): `docs/JUDGE.md` and the README now walk the TESTNET deployment with real chain 133 addresses, testnet explorer links and the site URL, and note that mainnet waits on funding (#20). `/agent` `buy 50 usdt` answers SIMULATED, REFUSED: `OverTradeCap`.
- [x] **Banned-word search.** Searched `web/`, `docs/` and `README.md` with `git grep -niE "pr[o]fit|\bap[y]\b|guarant[e]e|\balph[a]\b"`, skipping the product name. Fixed two hits in `docs/alphaproof.md` (video voice-over line in 9.2, risk table in 10.3). Remaining hits are allowed: the rule lines in `docs/alphaproof.md` 8.5, 9.4 and 9.5 that name the banned words, and a transparency flag passed to the WebGL renderer in `web/components/register.tsx`, which is code and never shown. The deployed site's server HTML has no hit.
- [ ] **UNVERIFIED facts are marked.** `docs/alphaproof.md` 10.4 lists 8 open items as UNVERIFIED; `docs/THREAT.md` has 3 marks and `docs/ROADMAP.md` 1. Nobody has re-checked whether any of them is now settled. Needs a human pass.
- [x] **Video link opens in an incognito window.** Published at https://www.youtube.com/watch?v=YKIvFkbSVww.
- [x] **DoraHacks BUIDL submitted, then reopened to check every link works.** Submitted: https://dorahacks.io/buidl/53066.
