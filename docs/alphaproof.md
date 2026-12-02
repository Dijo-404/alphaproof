# AlphaProof — Technical Build Doc (HSK Chain Seoul, Track 1)

Dec 2, 2026 · @VerixAI

## Overview

We ship AlphaProof to DoraHacks by **6:00 AM IST Thu 3 Dec** (hard deadline 9:30 AM IST = 13:00 KST): an AI trading agent on HSKSwap whose every prediction, and every abstention, is committed on HSK mainnet before the outcome, scored by the contract from the pool's own TWAP, and traded only through a vault it cannot bypass. We claim a verifiable record, not alpha.

This doc turns the AlphaProof brief into build-ready code and commands. The brief stays the source of truth for scope; where this doc adds something (code, exact commands), it says so.

| Area | Owner | Must-ship output |
| --- | --- | --- |
| Contracts, mainnet deploy, committer + trade keeper | Gokul | `PredictionLog` + `AgentVault` verified on chain 177, predictions flowing, 1 real swap, 1 reverted refusal tx |
| Model, data, backtest, reference poster | Dijo | Base-rate study, K + horizon frozen by 12:30 AM, `BACKTEST.md`, `model_v1.json` + hash (or a published "no edge" and v0 kept) |
| `/verify`, `/agent` chat, landing, docs, video, submission | Divesh | `/verify` recompute matching `scoreboard()`, chat box with real refusal, 2:30 video, BUILD submitted |

**Must-ship:** both contracts live and source-verified · predictions and abstentions flowing · 1 tiny real swap · 1 real reverted tx · `/verify` · small chat box · honest walk-forward report · README, THREAT, PROOF, AI\_USAGE · video · cover · BUILD submitted.

**Go-big (only after must-ship):** model v1 used live · 2 h horizon · Supra pull-proof gate · WETH/USDT pool · LLM chat · reliability chart and bootstrap CI chart · `verify-public.mjs`.

Code in this doc was written for this build and compiled as noted in each section; treat anything marked UNVERIFIED as a first-test check, not a fact.

## Chain facts and constants

All values below come from the brief's fact check (`hsk-verify/verify-facts.mjs`, run 2 Dec \~8:45 PM IST). Re-run it before deploying and before the demo; hard-code only what it confirms.

| Item | Value |
| --- | --- |
| Mainnet | chain 177, RPC `https://mainnet.hsk.xyz`, 2 s blocks, gas \~500 gwei, block gas limit 30M |
| Testnet (rehearsal only) | chain 133, RPC `https://testnet.hsk.xyz`, faucet `https://faucet.hsk.xyz` |
| Explorer | `https://hashkey.blockscout.com` (redirects to `hsk.blockscout.com`) |
| HSKSwap factory | `0x972cA9D1662F5e029cD18327D29026532E84c742` |
| SwapRouter02 | `0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3` |
| QuoterV2 | `0x603f70466fDdbE3F238220B9a74FFF419a2BbFDD` |
| WHSK (18 dec) | `0xB210D2120d57b758EE163cFfb43e73728c471Cf1` |
| USDT (6 dec) | `0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029` |
| Pool WHSK/USDT 0.3% | `0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC` — token0 WHSK, token1 USDT, fee 3000 |
| Pool state | spot \~0.0804 USDT/WHSK (tick ≈ −301534), cardinality 240, `observe` OK to 3 d, 7 d reverts `OLD`, \~2 swaps per 3 h |
| CEX reference | HashKey Global `https://api-glb.hashkey.com/quote/v1/klines?symbol=HSKUSDT&interval=5m&limit=1000` (\~3.5 d of 5 m); 24 h quote volume \~$12.5k |
| Supra feeds | stale on mainnet (last update \~16 Nov) — do not gate on them |

**Gas budget:** a 150k-gas tx at 500 gwei costs 0.075 HSK (under 1 US cent at \~$0.081/HSK). 80 HSK covers deploys plus \~200 keeper txs with margin.

**Tick math you will use everywhere:** price of WHSK in USDT (decimal-adjusted) = 1.0001^tick × 10^(18−6). At tick −301534 that is \~0.0804. One tick ≈ 1 bp, so `K = 10` ticks ≈ 0.1%.

**Open item (Divesh, before 10:15 PM):** how to get HSK and USDT onto chain 177 for the deployer. A participant in the Telegram group reported bridging USDT/USDC from Ethereum at `https://bridge.hashkeychain.net/`, then being stuck without HSK for gas (UNVERIFIED). Fastest path is likely buying HSK on an exchange that supports HSK Chain withdrawals.

## Repo setup

One fresh public repo `alphaproof-hsk`, MIT, created tonight (the rules require work built during the hackathon). Everyone works on `main` in their own folder, small commits.

**Tools:** Foundry (`curl -L https://foundry.paradigm.xyz | bash && foundryup`), Node 20+, Python 3.11+, `pm2` (`npm i -g pm2`), Vercel CLI optional.

```bash
gh repo create alphaproof-hsk --public --license mit --clone && cd alphaproof-hsk
mkdir -p contracts keeper model web abi deployments evidence docs scripts
cd contracts && forge init --no-git --no-commit . && rm -f src/Counter.sol test/Counter.t.sol script/Counter.s.sol
forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 --no-git
cd ..
```

**`contracts/foundry.toml`**

```toml
[profile.default]
src = "src"
out = "out"
libs = ["lib"]
solc_version = "0.8.24"
evm_version = "cancun"
optimizer = true
optimizer_runs = 200
remappings = ["@openzeppelin/=lib/openzeppelin-contracts/"]

[fuzz]
runs = 1000

[rpc_endpoints]
hsk = "${HSK_MAINNET_RPC}"
hsk_testnet = "${HSK_TESTNET_RPC}"
```

**`.gitignore`**

```
.env
.env.*
!.env.example
node_modules/
contracts/out/
contracts/cache/
contracts/broadcast/*/dry-run/
__pycache__/
.venv/
model/data/
.next/
```

**`.env.example`** (names only, never values)

```
HSK_MAINNET_RPC=https://mainnet.hsk.xyz
HSK_TESTNET_RPC=https://testnet.hsk.xyz
DEPLOYER_PRIVATE_KEY=
KEEPER_PRIVATE_KEY=
OWNER_ADDRESS=
KEEPER_ADDRESS=
POOL_ADDRESS=0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC
LOG_ADDRESS=
VAULT_ADDRESS=
NEXT_PUBLIC_RPC_URL=https://mainnet.hsk.xyz
NEXT_PUBLIC_LOG_ADDRESS=
NEXT_PUBLIC_VAULT_ADDRESS=
NEXT_PUBLIC_DEPLOY_BLOCK=
```

**Burner keys:** `cast wallet new` twice (deployer/owner, keeper). Paste the private keys only into your local `.env`. Never into chat, a screenshot or git.

**CI (`.github/workflows/ci.yml`):** runs `forge fmt --check && forge test` (no fork), `npm ci && npm run build` in `keeper/` and `web/`, `pytest -q` in `model/`, and a secret grep:

```yaml
name: ci
on: [push, pull_request]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { submodules: recursive }
      - uses: foundry-rs/foundry-toolchain@v1
      - run: cd contracts && forge build --sizes && forge test -vv
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: cd keeper && npm ci && npm run build
      - run: cd web && npm ci && npm run build
      - uses: actions/setup-python@v5
        with: { python-version: "3.11" }
      - run: cd model && pip install -r requirements.txt && pytest -q
      - name: no secrets
        run: "! git grep -nE '(PRIVATE_KEY|MNEMONIC)=[0-9a-fx]{20,}' -- . ':!*.example'"
```

## PredictionLog contract

PredictionLog stores each prediction with the pool's 10-minute TWAP tick at commit time. After the horizon, anyone can call `resolve(id)`: the contract reads the TWAP ending at `committedAt + horizon`, decides hit or miss, and adds the Brier term to an on-chain sum. Compiled with solc 0.8.24 and covered by the 17 tests in the tests section.

**Event definition (freeze K and horizon in `docs/decisions.md` by 12:30 AM):** `base` = 10-min TWAP tick at commit; `end` = 10-min TWAP tick ending at `commit + horizon`. UP hits when `end − base > K`; DOWN hits when `base − end > K` (strict). Brier per prediction:

```latex
\text{brier1e8} = (p_{\text{bps}} - 10000\cdot o)^2,\qquad o\in\{0,1\},\qquad \text{Brier}=\frac{\sum \text{brier1e8}}{10^8\,N}
```

If the pool's history no longer covers the end window (`observe` reverts `OLD`, about 3 days back), the prediction becomes VOID instead of being scored. The keeper resolves within minutes, so this only happens if it is down for days.

**Gas (from tests, includes test overhead):** `commit` \~140k, `resolve` \~60–90k, `abstain` \~50k. At 500 gwei a commit costs about 0.07 HSK.

**`src/interfaces/IUniswapV3PoolMinimal.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice The subset of the Uniswap V3 pool interface AlphaProof reads (HSKSwap is a V3 fork).
interface IUniswapV3PoolMinimal {
    function slot0()
        external
        view
        returns (
            uint160 sqrtPriceX96,
            int24 tick,
            uint16 observationIndex,
            uint16 observationCardinality,
            uint16 observationCardinalityNext,
            uint8 feeProtocol,
            bool unlocked
        );

    function observe(uint32[] calldata secondsAgos)
        external
        view
        returns (int56[] memory tickCumulatives, uint160[] memory secondsPerLiquidityCumulativeX128s);

    function token0() external view returns (address);
    function token1() external view returns (address);
    function fee() external view returns (uint24);
}
```

**`src/libraries/Twap.sol`** (own TWAP math, Uniswap-compatible rounding toward negative infinity, no GPL code)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IUniswapV3PoolMinimal} from "../interfaces/IUniswapV3PoolMinimal.sol";

/// @notice Own implementation (no GPL code copied) of a time-weighted average tick.
/// Rounding matches Uniswap's OracleLibrary: round toward negative infinity.
library Twap {
    /// @notice Average tick over [now - (endAgo + window), now - endAgo].
    function tickBetween(IUniswapV3PoolMinimal pool, uint32 endAgo, uint32 window) internal view returns (int24) {
        uint32[] memory ago = new uint32[](2);
        ago[0] = endAgo + window;
        ago[1] = endAgo;
        (int56[] memory cum,) = pool.observe(ago);
        return meanTick(cum[1] - cum[0], window);
    }

    function meanTick(int56 delta, uint32 window) internal pure returns (int24 tick) {
        int56 w = int56(uint56(window));
        tick = int24(delta / w);
        if (delta < 0 && (delta % w != 0)) tick--;
    }
}
```

**`src/PredictionLog.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IUniswapV3PoolMinimal} from "./interfaces/IUniswapV3PoolMinimal.sol";
import {Twap} from "./libraries/Twap.sol";

/// @title PredictionLog
/// @notice Commit a probabilistic prediction (or an abstention) BEFORE the outcome; the contract
/// itself resolves it from the pool's own TWAP and keeps a Brier score. Nobody posts outcomes.
///
/// Event definition (frozen in docs/decisions.md):
///   base = 10-min TWAP tick at commit; end = 10-min TWAP tick ending at commit + horizon.
///   UP   hit  <=> end - base >  thresholdTicks
///   DOWN hit  <=> base - end >  thresholdTicks
///   brier1e8 = (pBps - outcome * 10000)^2   (0 .. 1e8; divide by 1e8 for the usual 0..1 Brier)
contract PredictionLog is Ownable2Step {
    enum Dir {
        UP,
        DOWN
    }

    enum Status {
        OPEN,
        RESOLVED,
        VOID
    }

    struct Prediction {
        address predictor;
        uint40 committedAt;
        uint32 horizon;
        uint16 pBps;
        Dir dir;
        uint16 thresholdTicks;
        int24 baseTick;
        Status status;
        bool outcome;
        uint32 brier1e8;
        bytes32 predHash;
    }

    uint32 public constant WINDOW = 600; // TWAP window, seconds
    uint32 public constant MIN_HORIZON = 900; // 15 min
    uint32 public constant MAX_HORIZON = 86_400; // 24 h

    IUniswapV3PoolMinimal public immutable pool;

    mapping(address => bool) public isPredictor;
    Prediction[] internal _preds;

    uint256 public nResolved;
    uint256 public nVoid;
    uint256 public nAbstained;
    uint256 public nHits;
    uint256 public sumBrier1e8;

    error NotPredictor();
    error BadHorizon();
    error BadProbability();
    error BadThreshold();
    error NotOpen();
    error TooEarly();
    error HashMismatch();
    error UnknownId();
    error RenounceDisabled();

    event PredictorSet(address indexed who, bool ok);
    event PredictionCommitted(
        uint256 indexed id,
        address indexed predictor,
        bytes32 predHash,
        uint16 pBps,
        uint32 horizon,
        uint8 dir,
        uint16 thresholdTicks,
        int24 baseTick,
        uint40 committedAt
    );
    event Abstained(address indexed predictor, bytes32 featuresHash, uint8 reason, uint40 at);
    event PredictionRevealed(uint256 indexed id, bytes32 modelHash, bytes32 featuresHash);
    event PredictionResolved(uint256 indexed id, bool outcome, int24 endTick, uint32 brier1e8);
    event PredictionVoid(uint256 indexed id);

    constructor(address pool_, address owner_) Ownable(owner_) {
        pool = IUniswapV3PoolMinimal(pool_);
    }

    modifier onlyPredictor() {
        if (!isPredictor[msg.sender]) revert NotPredictor();
        _;
    }

    function setPredictor(address who, bool ok) external onlyOwner {
        isPredictor[who] = ok;
        emit PredictorSet(who, ok);
    }

    function renounceOwnership() public pure override {
        revert RenounceDisabled();
    }

    /// @param predHash keccak256(abi.encode(modelHash, featuresHash, pBps, horizon, uint8(dir), thresholdTicks, nonce))
    function commit(bytes32 predHash, uint16 pBps, uint32 horizon, Dir dir, uint16 thresholdTicks)
        external
        onlyPredictor
        returns (uint256 id)
    {
        if (horizon < MIN_HORIZON || horizon > MAX_HORIZON) revert BadHorizon();
        if (pBps > 10_000) revert BadProbability();
        if (thresholdTicks == 0) revert BadThreshold();

        int24 baseTick = Twap.tickBetween(pool, 0, WINDOW);
        id = _preds.length;
        _preds.push(
            Prediction({
                predictor: msg.sender,
                committedAt: uint40(block.timestamp),
                horizon: horizon,
                pBps: pBps,
                dir: dir,
                thresholdTicks: thresholdTicks,
                baseTick: baseTick,
                status: Status.OPEN,
                outcome: false,
                brier1e8: 0,
                predHash: predHash
            })
        );
        emit PredictionCommitted(
            id, msg.sender, predHash, pBps, horizon, uint8(dir), thresholdTicks, baseTick, uint40(block.timestamp)
        );
    }

    /// @notice "No edge right now" is recorded too, so bad calls cannot be hidden by silence.
    function abstain(bytes32 featuresHash, uint8 reason) external onlyPredictor {
        nAbstained++;
        emit Abstained(msg.sender, featuresHash, reason, uint40(block.timestamp));
    }

    /// @notice Optional: prove which model and inputs produced a committed prediction.
    function reveal(uint256 id, bytes32 modelHash, bytes32 featuresHash, uint256 nonce) external {
        Prediction storage p = _get(id);
        bytes32 h =
            keccak256(abi.encode(modelHash, featuresHash, p.pBps, p.horizon, uint8(p.dir), p.thresholdTicks, nonce));
        if (h != p.predHash) revert HashMismatch();
        emit PredictionRevealed(id, modelHash, featuresHash);
    }

    /// @notice Permissionless. Reads the pool TWAP for the 10 min ending at committedAt + horizon.
    /// If the pool's observation history no longer covers that window, the prediction is VOID.
    function resolve(uint256 id) external {
        Prediction storage p = _get(id);
        if (p.status != Status.OPEN) revert NotOpen();
        uint256 endTs = uint256(p.committedAt) + p.horizon;
        if (block.timestamp < endTs) revert TooEarly();

        uint32 endAgo = uint32(block.timestamp - endTs);
        uint32[] memory ago = new uint32[](2);
        ago[0] = endAgo + WINDOW;
        ago[1] = endAgo;

        try pool.observe(ago) returns (int56[] memory cum, uint160[] memory) {
            int24 endTick = Twap.meanTick(cum[1] - cum[0], WINDOW);
            int256 move = int256(endTick) - int256(p.baseTick);
            int256 k = int256(uint256(p.thresholdTicks));
            bool hit = p.dir == Dir.UP ? move > k : -move > k;

            int256 diff = int256(uint256(p.pBps)) - (hit ? int256(10_000) : int256(0));
            uint32 b = uint32(uint256(diff * diff));

            p.status = Status.RESOLVED;
            p.outcome = hit;
            p.brier1e8 = b;
            nResolved++;
            if (hit) nHits++;
            sumBrier1e8 += b;
            emit PredictionResolved(id, hit, endTick, b);
        } catch {
            p.status = Status.VOID;
            nVoid++;
            emit PredictionVoid(id);
        }
    }

    function getPrediction(uint256 id) external view returns (Prediction memory) {
        if (id >= _preds.length) revert UnknownId();
        return _preds[id];
    }

    function count() external view returns (uint256) {
        return _preds.length;
    }

    function scoreboard()
        external
        view
        returns (
            uint256 nCommitted,
            uint256 nResolved_,
            uint256 nVoid_,
            uint256 nAbstained_,
            uint256 nHits_,
            uint256 sumBrier1e8_
        )
    {
        return (_preds.length, nResolved, nVoid, nAbstained, nHits, sumBrier1e8);
    }

    function _get(uint256 id) internal view returns (Prediction storage) {
        if (id >= _preds.length) revert UnknownId();
        return _preds[id];
    }
}
```

**Commit hash recipe (the keeper and `reveal` must match exactly):** `predHash = keccak256(abi.encode(bytes32 modelHash, bytes32 featuresHash, uint16 pBps, uint32 horizon, uint8 dir, uint16 thresholdTicks, uint256 nonce))`. Save the nonce and features JSON in `evidence/` so any prediction can be revealed later.

## AgentVault contract

AgentVault holds the trading funds; the keeper can only open a long WHSK position backed by a fresh, committed UP prediction, within caps the owner sets, and the owner can never raise those caps above the immutable hard limits. The keeper cannot withdraw. Compiled with solc 0.8.24; every gate below has its own passing test.

| Gate (custom error) | Fires when | Trust |
| --- | --- | --- |
| `OverTradeCap` | `usdtIn` > `params.tradeUsdt` or > immutable `HARD_MAX_TRADE_USDT` | trustless |
| `Cooldown` | less than `cooldown` s since the last buy | trustless |
| `DailyLossCap` / `TooManyTrades` | realised loss or buy count for the UTC day hits the cap | trustless |
| `PositionOpen` | a position is already open (one at a time) | trustless |
| `PredNotOpen` / `PredNotUp` / `PredBelowMinP` / `PredictorNotAllowed` | backing prediction resolved, not UP, below `minPBps`, or not from an allowed predictor | trustless |
| `PredNotFresh` | prediction committed more than 300 s ago | trustless |
| `TwapDeviation` | \|spot tick − 10-min TWAP tick\| > `maxTwapDevTicks` | trustless (pool data) |
| `RefStale` / `RefDeviation` | keeper reference older than `refMaxAge`, or pool spot more than `maxRefDevBps` from it | keeper-attested |
| router `Too little received` | fill worse than reference price minus `maxSlipBps` (minOut computed on chain) | keeper-attested |
| `PostTradeDeviation` | our own swap moved the pool more than `maxSlipBps` ticks (whole tx reverts) | trustless |
| `Paused` | owner paused; `close` still works | owner |

**Suggested deploy values:** hard caps `10e6` USDT per trade, `100` bps slippage, `50` ticks TWAP deviation. Starting `Params`: `tradeUsdt 5e6, cooldown 1800, minPBps <from backtest, start 2000>, stopTicks 100, maxSlipBps 100, maxTwapDevTicks 30, maxRefDevBps 150, refMaxAge 600, dailyLossCapUsdt 3e6, maxTradesPerDay 6`. The pool was about 75 bps from the CEX on 2 Dec, so `maxRefDevBps` below \~100 may refuse every trade; check `currentSpot1e6()` against the CEX before setting it.

**Price helper:** token0 = WHSK (18 dec), token1 = USDT (6 dec), so USDT per WHSK scaled 1e6 is:

```latex
\text{price1e6} = \frac{\text{sqrtPriceX96}^2 \cdot 10^{18}}{2^{192}}
```

The test `test_price_helper_matches_pool_spot` checks it round-trips 0.0804 within 1 unit.

**`src/interfaces/ISwapRouter02Minimal.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice Uniswap SwapRouter02 exactInputSingle. Its params struct has NO deadline field
/// (unlike the original SwapRouter). Confirm against HSKSwap in the first fork test.
interface ISwapRouter02Minimal {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}
```

**`src/AgentVault.sol`**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IUniswapV3PoolMinimal} from "./interfaces/IUniswapV3PoolMinimal.sol";
import {ISwapRouter02Minimal} from "./interfaces/ISwapRouter02Minimal.sol";
import {Twap} from "./libraries/Twap.sol";
import {PredictionLog} from "./PredictionLog.sol";

/// @title AgentVault
/// @notice Holds the trading funds. The keeper (the AI agent's key) can only open a long WHSK
/// position backed by a fresh, committed UP prediction, inside caps the owner sets, and the owner
/// can never raise those caps above the immutable hard limits. The keeper cannot withdraw.
///
/// Trust model: the TWAP gate is trustless (pool data). The CEX reference price is keeper-attested
/// (bounded by freshness + deviation limits) and labelled as trusted in docs/THREAT.md.
contract AgentVault is Ownable2Step, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    struct Params {
        uint128 tradeUsdt; // max USDT (6 dec) per buy
        uint32 cooldown; // seconds between buys
        uint16 minPBps; // minimum committed probability to act on
        uint16 stopTicks; // stop if 10-min TWAP falls this many ticks below entry
        uint16 maxSlipBps; // slippage bound vs reference price, and max post-trade tick move
        uint16 maxTwapDevTicks; // |spot tick - 10-min TWAP tick| allowed at entry
        uint16 maxRefDevBps; // |pool spot - keeper reference| allowed at entry
        uint32 refMaxAge; // seconds a reference stays usable
        uint128 dailyLossCapUsdt; // realised loss per UTC day that blocks new buys
        uint8 maxTradesPerDay;
    }

    struct Position {
        bool open;
        uint256 predId;
        uint256 whsk; // WHSK held (18 dec)
        uint256 usdtIn; // USDT spent (6 dec)
        int24 entryTick; // 10-min TWAP tick at entry
        uint40 openedAt;
        uint40 closeAfter; // committedAt + horizon of the backing prediction
    }

    uint32 public constant TWAP_WINDOW = 600;
    uint32 public constant MAX_PRED_AGE = 300;
    uint24 public constant FEE = 3000;
    uint16 public constant MAX_REF_DEV_BPS_LIMIT = 2000;

    PredictionLog public immutable log;
    ISwapRouter02Minimal public immutable router;
    IUniswapV3PoolMinimal public immutable pool;
    IERC20 public immutable whsk;
    IERC20 public immutable usdt;
    uint128 public immutable HARD_MAX_TRADE_USDT;
    uint16 public immutable HARD_MAX_SLIP_BPS;
    uint16 public immutable HARD_MAX_DEV_TICKS;

    address public keeper;
    Params public params;
    Position public position;

    uint128 public refPrice1e6; // USDT per WHSK, scaled 1e6 (keeper-attested)
    uint64 public refTs;

    uint40 public lastTradeAt;
    uint32 public dayIndex;
    uint8 public tradesToday;
    uint128 public lossToday;

    error NotKeeper();
    error OverTradeCap();
    error Cooldown();
    error DailyLossCap();
    error TooManyTrades();
    error PositionOpen();
    error NoPosition();
    error PredNotFresh();
    error PredNotOpen();
    error PredNotUp();
    error PredBelowMinP();
    error PredictorNotAllowed();
    error TwapDeviation();
    error RefStale();
    error RefDeviation();
    error PostTradeDeviation();
    error OverHardLimit();
    error BadRef();
    error StopNotHit();
    error RenounceDisabled();

    event KeeperSet(address indexed keeper);
    event ParamsSet(Params p);
    event RefPosted(uint128 priceUsdt1e6, uint64 ts);
    event TradeExecuted(
        uint256 indexed predId, uint8 side, uint256 amountIn, uint256 amountOut, int24 spotTick, int24 twapTick
    );
    event PositionClosed(uint256 indexed predId, uint8 reason, uint256 usdtOut, int256 pnlUsdt);
    event StopTriggered(address indexed by, int24 twapTick, int24 entryTick);

    constructor(
        address owner_,
        address keeper_,
        address log_,
        address router_,
        address pool_,
        address whsk_,
        address usdt_,
        uint128 hardMaxTradeUsdt,
        uint16 hardMaxSlipBps,
        uint16 hardMaxDevTicks
    ) Ownable(owner_) {
        keeper = keeper_;
        log = PredictionLog(log_);
        router = ISwapRouter02Minimal(router_);
        pool = IUniswapV3PoolMinimal(pool_);
        whsk = IERC20(whsk_);
        usdt = IERC20(usdt_);
        HARD_MAX_TRADE_USDT = hardMaxTradeUsdt;
        HARD_MAX_SLIP_BPS = hardMaxSlipBps;
        HARD_MAX_DEV_TICKS = hardMaxDevTicks;
        emit KeeperSet(keeper_);
    }

    modifier onlyKeeper() {
        if (msg.sender != keeper) revert NotKeeper();
        _;
    }

    // ---------------------------------------------------------------- owner

    function setParams(Params calldata p) external onlyOwner {
        if (
            p.tradeUsdt > HARD_MAX_TRADE_USDT || p.maxSlipBps > HARD_MAX_SLIP_BPS
                || p.maxTwapDevTicks > HARD_MAX_DEV_TICKS || p.maxRefDevBps > MAX_REF_DEV_BPS_LIMIT
        ) revert OverHardLimit();
        params = p;
        emit ParamsSet(p);
    }

    function setKeeper(address k) external onlyOwner {
        keeper = k;
        emit KeeperSet(k);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function withdraw(address token, address to, uint256 amt) external onlyOwner {
        IERC20(token).safeTransfer(to, amt);
    }

    function renounceOwnership() public pure override {
        revert RenounceDisabled();
    }

    // ---------------------------------------------------------------- keeper

    function postRef(uint128 priceUsdt1e6, uint64 ts) external onlyKeeper {
        if (priceUsdt1e6 == 0 || ts > block.timestamp) revert BadRef();
        refPrice1e6 = priceUsdt1e6;
        refTs = ts;
        emit RefPosted(priceUsdt1e6, ts);
    }

    /// @notice Open a long WHSK position with USDT, backed by committed prediction `predId`.
    function buy(uint256 predId, uint256 usdtIn) external onlyKeeper whenNotPaused nonReentrant {
        Params memory p = params;
        if (usdtIn == 0 || usdtIn > p.tradeUsdt || usdtIn > HARD_MAX_TRADE_USDT) revert OverTradeCap();
        if (block.timestamp < uint256(lastTradeAt) + p.cooldown) revert Cooldown();
        _rollDay();
        if (lossToday >= p.dailyLossCapUsdt && p.dailyLossCapUsdt != 0) revert DailyLossCap();
        if (tradesToday >= p.maxTradesPerDay) revert TooManyTrades();
        if (position.open) revert PositionOpen();

        PredictionLog.Prediction memory pr = log.getPrediction(predId);
        if (!log.isPredictor(pr.predictor)) revert PredictorNotAllowed();
        if (pr.status != PredictionLog.Status.OPEN) revert PredNotOpen();
        if (pr.dir != PredictionLog.Dir.UP) revert PredNotUp();
        if (pr.pBps < p.minPBps) revert PredBelowMinP();
        if (block.timestamp > uint256(pr.committedAt) + MAX_PRED_AGE) revert PredNotFresh();

        (uint160 sqrtP, int24 spotTick,,,,,) = pool.slot0();
        int24 twapTick = Twap.tickBetween(pool, 0, TWAP_WINDOW);
        if (_absDiff(spotTick, twapTick) > p.maxTwapDevTicks) revert TwapDeviation();

        uint256 ref = refPrice1e6;
        if (ref == 0 || block.timestamp > uint256(refTs) + p.refMaxAge) revert RefStale();
        uint256 spot1e6 = spotPrice1e6(sqrtP);
        if (_bpsDiff(spot1e6, ref) > p.maxRefDevBps) revert RefDeviation();

        // minOut from the reference price, never from the keeper.
        uint256 expectedWhsk = Math.mulDiv(usdtIn, 1e18, ref);
        uint256 minOut = expectedWhsk * (10_000 - p.maxSlipBps) / 10_000;
        uint256 out = _swap(usdt, whsk, usdtIn, minOut);

        (, int24 spotAfter,,,,,) = pool.slot0();
        if (_absDiff(spotAfter, spotTick) > p.maxSlipBps) revert PostTradeDeviation();

        position = Position({
            open: true,
            predId: predId,
            whsk: out,
            usdtIn: usdtIn,
            entryTick: twapTick,
            openedAt: uint40(block.timestamp),
            closeAfter: uint40(uint256(pr.committedAt) + pr.horizon)
        });
        lastTradeAt = uint40(block.timestamp);
        tradesToday++;
        emit TradeExecuted(predId, 0, usdtIn, out, spotTick, twapTick);
    }

    /// @notice Exit is always allowed for the keeper, even when paused.
    function close(uint8 reason) external onlyKeeper nonReentrant {
        _close(reason);
    }

    /// @notice Anyone can force the stop-loss once the 10-min TWAP is stopTicks below entry.
    function triggerStop() external nonReentrant {
        if (!position.open) revert NoPosition();
        int24 twapTick = Twap.tickBetween(pool, 0, TWAP_WINDOW);
        int24 entry = position.entryTick;
        if (int256(twapTick) > int256(entry) - int256(uint256(params.stopTicks))) revert StopNotHit();
        emit StopTriggered(msg.sender, twapTick, entry);
        _close(2);
    }

    // ---------------------------------------------------------------- views

    /// @notice USDT (6 dec) per 1 WHSK (18 dec), scaled 1e6, from sqrtPriceX96 (token0 = WHSK).
    function spotPrice1e6(uint160 sqrtP) public pure returns (uint256) {
        uint256 s = uint256(sqrtP);
        return Math.mulDiv(Math.mulDiv(s, s, 1 << 64), 1e18, 1 << 128);
    }

    function currentSpot1e6() external view returns (uint256) {
        (uint160 sqrtP,,,,,,) = pool.slot0();
        return spotPrice1e6(sqrtP);
    }

    // ---------------------------------------------------------------- internal

    function _close(uint8 reason) internal {
        Position memory pos = position;
        if (!pos.open) revert NoPosition();
        (uint160 sqrtP, int24 spotTick,,,,,) = pool.slot0();
        uint256 fair = Math.mulDiv(pos.whsk, spotPrice1e6(sqrtP), 1e18);
        uint256 minOut = fair * (10_000 - params.maxSlipBps) / 10_000;
        delete position;
        uint256 out = _swap(whsk, usdt, pos.whsk, minOut);

        int256 pnl = int256(out) - int256(pos.usdtIn);
        _rollDay();
        if (pnl < 0) lossToday += uint128(uint256(-pnl));
        emit TradeExecuted(pos.predId, 1, pos.whsk, out, spotTick, Twap.tickBetween(pool, 0, TWAP_WINDOW));
        emit PositionClosed(pos.predId, reason, out, pnl);
    }

    function _swap(IERC20 tokenIn, IERC20 tokenOut, uint256 amountIn, uint256 minOut) internal returns (uint256 out) {
        tokenIn.forceApprove(address(router), amountIn);
        out = router.exactInputSingle(
            ISwapRouter02Minimal.ExactInputSingleParams({
                tokenIn: address(tokenIn),
                tokenOut: address(tokenOut),
                fee: FEE,
                recipient: address(this),
                amountIn: amountIn,
                amountOutMinimum: minOut,
                sqrtPriceLimitX96: 0
            })
        );
        tokenIn.forceApprove(address(router), 0);
    }

    function _rollDay() internal {
        uint32 d = uint32(block.timestamp / 1 days);
        if (d != dayIndex) {
            dayIndex = d;
            tradesToday = 0;
            lossToday = 0;
        }
    }

    function _absDiff(int24 a, int24 b) internal pure returns (uint256) {
        int256 d = int256(a) - int256(b);
        return uint256(d < 0 ? -d : d);
    }

    function _bpsDiff(uint256 a, uint256 b) internal pure returns (uint256) {
        uint256 d = a > b ? a - b : b - a;
        return d * 10_000 / b;
    }
}
```

**Close reasons (the `uint8` in `PositionClosed`):** 1 = horizon end (keeper), 2 = stop (anyone via `triggerStop`), 3 = manual (owner asked the keeper to exit). Document these in `ARCHITECTURE.md`.

## Tests, deploy and verify

46 Foundry tests pass against these exact sources: 17 for PredictionLog (including a 1,000-run fuzz that Brier never exceeds 1e8), 24 for AgentVault (one per gate plus roles, stop and close), and 5 mainnet fork tests. The fork tests were skipped here because this sandbox cannot reach the HSK RPC, so run them locally before deploying. The full test files and mocks are in the code bundle attached in chat (`alphaproof-code.zip`); file names and what each covers are below.

| File | Tests | What it proves |
| --- | --- | --- |
| `test/PredictionLog.t.sol` | 17 | baseTick from `observe`; predictor, horizon, probability guards; UP/DOWN hit and miss with exact Brier (p=7000: hit 9e6, miss 49e6); strict threshold; no double resolve; scoreboard equals sum of events; VOID on `OLD`; reveal match and mismatch; negative-tick rounding; renounce disabled; fuzz |
| `test/AgentVault.t.sol` | 24 | buy then close round trip; recipient is the vault; price helper; every revert gate in the gate table; hard limits on `setParams`; keeper cannot withdraw or set params; owner withdraw; close works while paused; permissionless stop only below entry |
| `test/Fork.t.sol` | 5 | real pool is WHSK/USDT 0.3%; `observe(600)` works; price helper in a sane range; a real 2 USDT buy and close through SwapRouter02; commit/resolve plumbing on a warped fork (labelled SIMULATED) |
| `test/mocks/Mocks.sol` | — | `MockERC20`, `MockPool` (piecewise tick history with Uniswap-style cumulatives, `OLD` revert), `MockRouter` (settable price, optional price impact) |

**Commands**

```bash
cd contracts
forge build --sizes                     # AgentVault ~11.2 KB, PredictionLog ~6.1 KB runtime
forge test -vv                          # 46 tests (fork tests skip without FORK=1)
forge test --fuzz-runs 2000             # once before deploy
FORK=1 HSK_MAINNET_RPC=https://mainnet.hsk.xyz forge test --match-contract ForkTest -vvv
```

Run the fork test first: it confirms the SwapRouter02 struct (no `deadline` field) and the price helper against the live pool. If `test_fork_buy_swaps_through_router02` fails with a decode error, the router is the older `SwapRouter` and the struct needs a `deadline` field.

**`script/Deploy.s.sol`** (the broadcaster must be the owner, because it calls `setPredictor` and `setParams`)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {PredictionLog} from "../src/PredictionLog.sol";
import {AgentVault} from "../src/AgentVault.sol";

/// Usage (deployer key = owner key, both burner):
///   forge script script/Deploy.s.sol --rpc-url $HSK_MAINNET_RPC --private-key $DEPLOYER_PRIVATE_KEY --broadcast
/// Set DEPLOY_VAULT=false to deploy only PredictionLog first.
/// Later, set EXISTING_LOG=<PredictionLog address> to deploy only the vault against it.
contract Deploy is Script {
    address constant POOL = 0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC;
    address constant ROUTER = 0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3;
    address constant WHSK = 0xB210D2120d57b758EE163cFfb43e73728c471Cf1;
    address constant USDT = 0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029;

    function run() external {
        require(block.chainid == 177 || block.chainid == 133, "chain 177 or 133 only");
        address owner = vm.envAddress("OWNER_ADDRESS");
        address keeper = vm.envAddress("KEEPER_ADDRESS");
        bool deployVault = vm.envOr("DEPLOY_VAULT", true);
        address existing = vm.envOr("EXISTING_LOG", address(0));

        vm.startBroadcast();
        PredictionLog plog;
        if (existing == address(0)) {
            plog = new PredictionLog(POOL, owner);
            plog.setPredictor(keeper, true); // works because the broadcaster is the owner
            console2.log("PredictionLog", address(plog));
        } else {
            plog = PredictionLog(existing);
            console2.log("PredictionLog (existing)", existing);
        }

        if (deployVault) {
            AgentVault vault = new AgentVault(
                owner, keeper, address(plog), ROUTER, POOL, WHSK, USDT, 10e6, /* hard max trade */ 100, /* slip bps */ 50 /* dev ticks */
            );
            vault.setParams(
                AgentVault.Params({
                    tradeUsdt: 5e6,
                    cooldown: 1800,
                    minPBps: 2000,
                    stopTicks: 100,
                    maxSlipBps: 100,
                    maxTwapDevTicks: 30,
                    maxRefDevBps: 150,
                    refMaxAge: 600,
                    dailyLossCapUsdt: 3e6,
                    maxTradesPerDay: 6
                })
            );
            console2.log("AgentVault", address(vault));
        }
        vm.stopBroadcast();
    }
}
```

**Deploy sequence (Gokul, M2 then M5)**

1. Rehearse on a fork, no broadcast: `forge script script/Deploy.s.sol --fork-url $HSK_MAINNET_RPC --private-key $DEPLOYER_PRIVATE_KEY`.
2. PredictionLog first if the vault is not ready: `DEPLOY_VAULT=false forge script script/Deploy.s.sol --rpc-url $HSK_MAINNET_RPC --private-key $DEPLOYER_PRIVATE_KEY --broadcast`. Start the committer immediately.

   Vault later, against that log: `EXISTING_LOG=<PredictionLog address> forge script script/Deploy.s.sol --rpc-url $HSK_MAINNET_RPC --private-key $DEPLOYER_PRIVATE_KEY --broadcast` (deploys only AgentVault and sets its params).
3. Vault later: write a 10-line `DeployVault.s.sol` that takes `LOG_ADDRESS` from env, or redeploy both if no predictions exist yet.
4. Fund the vault: `cast send $USDT "transfer(address,uint256)" $VAULT_ADDRESS 30000000 --rpc-url $HSK_MAINNET_RPC --private-key $DEPLOYER_PRIVATE_KEY` (30 USDT).
5. Fund the keeper with \~20 HSK of gas from the deployer.
6. Record addresses, tx hashes and the deploy block in `deployments/mainnet.json`; copy ABIs: `jq .abi out/PredictionLog.sol/PredictionLog.json > ../abi/PredictionLog.json` (same for AgentVault).

**Verify on Blockscout** (UNVERIFIED for this chain; if it fails use Blockscout's "Verify & publish" UI with `forge flatten` output, solc 0.8.24, optimizer 200, EVM cancun):

```bash
forge verify-contract $LOG_ADDRESS src/PredictionLog.sol:PredictionLog \
  --chain-id 177 --verifier blockscout --verifier-url https://hashkey.blockscout.com/api/ \
  --constructor-args $(cast abi-encode "constructor(address,address)" $POOL_ADDRESS $OWNER_ADDRESS)

forge verify-contract $VAULT_ADDRESS src/AgentVault.sol:AgentVault \
  --chain-id 177 --verifier blockscout --verifier-url https://hashkey.blockscout.com/api/ \
  --constructor-args $(cast abi-encode "constructor(address,address,address,address,address,address,address,uint128,uint16,uint16)" \
    $OWNER_ADDRESS $KEEPER_ADDRESS $LOG_ADDRESS 0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3 $POOL_ADDRESS \
    0xB210D2120d57b758EE163cFfb43e73728c471Cf1 0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029 10000000 100 50)
```

**The real refusal tx (must-ship).** `eth_estimateGas` fails on a revert, so force a gas limit; the tx mines and reverts with `OverTradeCap`:

```bash
cast send $VAULT_ADDRESS "buy(uint256,uint256)" $PRED_ID 50000000 \
  --gas-limit 400000 --rpc-url $HSK_MAINNET_RPC --private-key $KEEPER_PRIVATE_KEY
# the tx reverts on purpose; open it on Blockscout: with verified source it shows the decoded error (OverTradeCap)
# or, without sending anything:
cast call $VAULT_ADDRESS "buy(uint256,uint256)" $PRED_ID 50000000 --from $KEEPER_ADDRESS --rpc-url $HSK_MAINNET_RPC
# prints the revert selector; `cast sig "OverTradeCap()"` gives the selector to compare against
```

Save the hash to `evidence/refusal.txt`. One tiny real swap is produced by the keeper's normal loop, or manually: post a ref, commit an UP prediction, then `buy(id, 2000000)` within 300 s.

## Model pipeline (Dijo)

The pipeline fetches about 3 days of CEX candles and pool TWAP ticks, labels each 5-minute grid point exactly as the contract will, and trains one L2 logistic regression per direction with purged walk-forward folds. It publishes the result even when there is no edge. It runs end to end: 5 pytest checks pass, and a dry run on synthetic data produced the report, the model hash and the parity fixture. That synthetic run correctly concluded "no edge, keep v0". No real-data number exists yet.

**Run order**

```bash
cd model && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
pytest -q                                   # 5 tests: rounding, label = contract, no lookahead, purging, hash stable
python fetch_data.py --days 3               # data/cex_5m.csv + data/pool_grid.csv (observe reverts OLD past ~3 d)
python base_rates.py                        # M3: table of UP/DOWN rates for K in {5,10,20,30}, H in {30 min, 2 h}
# -> freeze K and H in docs/decisions.md by 12:30 AM and tell Gokul
python train_walkforward.py --horizon 1800 --k 10   # M4: docs/BACKTEST.md, model_v1.json, model_hash.txt, fixtures/parity.json
```

**Choosing K and horizon (by 12:30 AM).** Pick the smallest K whose UP and DOWN base rates are both 10–35% with at least 30 events each. The pool sees about 2 swaps per 3 hours, so at 30 minutes most windows have zero movement. If K = 5 at 30 min still gives under 10%, take the 2 h horizon. That gives fewer samples but real events. Contract limits: horizon 900–86,400 s; K ≥ 1 tick.

| Feature | Definition at time t (past data only) |
| --- | --- |
| `gap_bps` | (CEX close of the last closed 5 m candle − pool 10-min TWAP price) / pool price × 10⁴ |
| `ret_5m`, `ret_30m` | log(CEX close now / CEX close 5 or 30 min earlier) |
| `vol_30m` | sample std of the last six 5 m CEX log returns |
| `pool_chg_30m` | TWAP tick now − TWAP tick 30 min earlier |
| `mins_since_pool_move` | minutes since the 10-min TWAP tick last changed on the 5-min grid, capped at 360 (the live keeper looks back 6 h, so training and serving match) |
| `hour_sin`, `hour_cos` | hour of day (UTC) on the unit circle |

**Label (identical to the contract):** base = TWAP tick at t, end = TWAP tick at t + H, UP = end − base > K, DOWN = base − end > K. `test_label_matches_contract_definition` mirrors the Foundry hit/miss cases and `test_mean_tick_matches_contract_rounding` mirrors the Solidity rounding test.

**Walk-forward:** the first 40% of samples is the first training window, then 5 expanding folds. Training rows are purged so their label window ends before the test fold starts. The abstain band δ is chosen on an inner 70/30 split of the training rows only. It is the δ from {0, 0.02, 0.05, 0.08, 0.12, 0.2} with the best Brier skill on covered rows and at least 15% coverage. If none beats climatology, δ = 1, which means always abstain. The report gives per-fold Brier for the model, climatology and p = 0.5, pooled Brier skill with a 90% block-bootstrap interval (1-hour blocks), coverage, and a reliability table.

```latex
\text{BSS} = 1 - \frac{\text{Brier}_{\text{model}}}{\text{Brier}_{\text{climatology}}}
```

**Switch rule:** The rule is checked per direction: a direction passes only if its pooled BSS on covered rows is above 0 and the lower end of its 90% block-bootstrap interval is above 0. `model/train.py` exports a failing direction in `model_v1.json` with δ = 1, so it always abstains, and writes `use_v1` per direction and overall in `model/report.json`. The overall `use_v1` is true only when both directions pass. The operator sets `MODEL=v1` for the keeper only when the overall `use_v1` is true; the keeper does not read `report.json` itself. Otherwise it stays on v0 (BASELINE) and `BACKTEST.md` says "NO EDGE shown" for each failing direction. Never call any result significant.

**Model export:** `model_v1.json` is written as canonical JSON (`sort_keys`, no spaces) and hashed with keccak256 over the exact file bytes; the keeper hashes the same bytes with viem. Per direction it stores `mean`, `scale`, `coef`, `intercept`, `base_rate`, `delta`. The keeper computes p = 1 / (1 + e^−(intercept + Σ coef·(x − mean)/scale)) and must match `fixtures/parity.json` within 1e-9.

**`model/common.py`**

```python
"""Shared definitions. The label here MUST equal PredictionLog's on-chain event definition."""
from __future__ import annotations

import math

import numpy as np

WINDOW = 600  # seconds, TWAP window (PredictionLog.WINDOW)
GRID = 300  # seconds between samples (aligns with 5m CEX candles)
SINCE_CAP_MIN = 360.0  # cap for mins_since_pool_move (keeper looks back 6 h)
FEATURES = [
    "gap_bps",
    "ret_5m",
    "ret_30m",
    "vol_30m",
    "pool_chg_30m",
    "mins_since_pool_move",
    "hour_sin",
    "hour_cos",
]


def mean_tick(delta: int, window: int = WINDOW) -> int:
    """Same rounding as Twap.meanTick: toward negative infinity."""
    q = int(delta / window)  # truncates toward zero
    if delta < 0 and delta % window != 0:
        q -= 1
    return q


def tick_to_price(tick: float) -> float:
    """USDT per WHSK. token0 = WHSK (18 dec), token1 = USDT (6 dec)."""
    return (1.0001 ** tick) * 1e12


def label(base_tick: int, end_tick: int, k: int, direction: str) -> int:
    """UP hit  <=> end - base > K ;  DOWN hit <=> base - end > K   (strict, like the contract)."""
    move = end_tick - base_tick
    return int(move > k) if direction == "up" else int(-move > k)


def brier(p: np.ndarray, y: np.ndarray) -> float:
    return float(np.mean((p - y) ** 2))


def hour_features(ts: int) -> tuple[float, float]:
    h = (ts % 86400) / 3600.0
    return math.sin(2 * math.pi * h / 24), math.cos(2 * math.pi * h / 24)
```

**`model/fetch_data.py`** (the RPC returns 403 to Python's default user agent, so it sends its own; the klines response is an array of arrays `[openTime ms, open, high, low, close, volume, …]` per [HashKey Global's API docs](https://hashkeyglobal-apidoc.readme.io/reference/get-kline), which disagree on whether max `limit` is 100 or 1000, so it pages with `endTime` either way)

```python
"""Fetch CEX 5m candles (HashKey Global HSKUSDT) and the pool's 10-min TWAP tick on a 5-min grid.

Usage:  python fetch_data.py --days 3
Writes: data/cex_5m.csv (open_ms, close)  and  data/pool_grid.csv (ts, cum, twap_tick)
"""
from __future__ import annotations

import argparse
import os
import time
from pathlib import Path

import pandas as pd
import requests
from eth_abi import decode, encode

from common import GRID, WINDOW, mean_tick

RPC = os.environ.get("HSK_MAINNET_RPC", "https://mainnet.hsk.xyz")
POOL = os.environ.get("POOL_ADDRESS", "0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC")
CEX = "https://api-glb.hashkey.com/quote/v1/klines"
UA = {"User-Agent": "alphaproof/1.0", "content-type": "application/json"}  # RPC 403s Python's default UA
OBSERVE = bytes.fromhex("883bdbfd")  # observe(uint32[])
DATA = Path(__file__).parent / "data"


def rpc(method: str, params: list):
    r = requests.post(RPC, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, headers=UA, timeout=30)
    r.raise_for_status()
    j = r.json()
    if "error" in j:
        raise RuntimeError(j["error"])
    return j["result"]


def observe(seconds_agos: list[int], block: str = "latest") -> list[int]:
    data = "0x" + (OBSERVE + encode(["uint32[]"], [seconds_agos])).hex()
    res = rpc("eth_call", [{"to": POOL, "data": data}, block])
    cums, _ = decode(["int56[]", "uint160[]"], bytes.fromhex(res[2:]))
    return list(cums)


def fetch_pool_grid(days: float) -> pd.DataFrame:
    """Cumulative ticks on a GRID-second grid ending at the latest block; 10-min TWAP per point."""
    head = rpc("eth_getBlockByNumber", ["latest", False])
    block_no, now = head["number"], int(head["timestamp"], 16)
    n = int(days * 86400 // GRID)
    agos = [i * GRID for i in range(n + WINDOW // GRID, -1, -1)]  # oldest first, +2 points for the first TWAP
    cums: list[int] = []
    for i in range(0, len(agos), 100):  # chunk to keep eth_call small
        cums += observe(agos[i : i + 100], block_no)
    df = pd.DataFrame({"ts": [now - a for a in agos], "cum": cums})
    step = WINDOW // GRID
    df["twap_tick"] = [
        mean_tick(df.cum[i] - df.cum[i - step]) if i >= step else None for i in range(len(df))
    ]
    return df.dropna().astype({"twap_tick": int}).reset_index(drop=True)


def fetch_cex(days: float, symbol: str = "HSKUSDT") -> pd.DataFrame:
    """Pages backwards with endTime. The docs disagree on max limit (100 vs 1000): we ask for 1000
    and keep paging until we have enough or the API stops returning older candles."""
    want_from = int((time.time() - days * 86400 - 3600) * 1000)
    rows, end = [], None
    for _ in range(60):
        q = {"symbol": symbol, "interval": "5m", "limit": 1000}
        if end:
            q["endTime"] = end
        r = requests.get(CEX, params=q, headers=UA, timeout=30)
        r.raise_for_status()
        batch = r.json()
        if isinstance(batch, dict):  # some APIs wrap: {"data": [...]}
            batch = batch.get("data", [])
        if not batch:
            break
        rows += [(int(k[0]), float(k[4])) for k in batch]  # [openTime ms, open, high, low, close, ...]
        oldest = min(int(k[0]) for k in batch)
        if oldest <= want_from or (end and oldest >= end):
            break
        end = oldest - 1
    df = pd.DataFrame(rows, columns=["open_ms", "close"]).drop_duplicates("open_ms").sort_values("open_ms")
    return df[df.open_ms >= want_from].reset_index(drop=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=float, default=3.0)  # observe() reverts OLD beyond ~3 days
    a = ap.parse_args()
    DATA.mkdir(exist_ok=True)
    cex = fetch_cex(a.days)
    cex.to_csv(DATA / "cex_5m.csv", index=False)
    pool = fetch_pool_grid(a.days)
    pool.to_csv(DATA / "pool_grid.csv", index=False)
    print(f"cex candles: {len(cex)}")
    print(f"pool grid points: {len(pool)}  distinct twap ticks: {pool.twap_tick.nunique()}")
```

If `fetch_pool_grid` reverts with `OLD`, rerun with `--days 2.5`. If the CEX returns fewer candles than the pool grid, the feature builder simply skips grid points without CEX history.

**`model/features.py`**

```python
"""Features at time t use only data available at t (no lookahead). Labels use t..t+H exactly like the contract."""
from __future__ import annotations

import numpy as np
import pandas as pd

from common import FEATURES, GRID, SINCE_CAP_MIN, hour_features, label, tick_to_price


def cex_close_at(cex: pd.DataFrame, ts: int) -> float | None:
    """Close of the last 5m candle that has CLOSED by ts (open + 300 s <= ts)."""
    closed = cex[cex.open_ms + 300_000 <= ts * 1000]
    return None if closed.empty else float(closed.close.iloc[-1])


def build(cex: pd.DataFrame, pool: pd.DataFrame, horizon: int, k: int) -> pd.DataFrame:
    """One row per pool grid point: features (past only) + UP/DOWN labels (future, contract definition)."""
    pool = pool.sort_values("ts").reset_index(drop=True)
    cex = cex.sort_values("open_ms").reset_index(drop=True)
    tick_at = dict(zip(pool.ts, pool.twap_tick))
    h_steps, s30 = horizon // GRID, 1800 // GRID

    # minutes since the TWAP tick last changed, capped at SINCE_CAP_MIN so the live keeper (which
    # only looks back SINCE_CAP_MIN minutes) computes the identical value
    last_move, since = None, []
    for i, t in enumerate(pool.ts):
        if i > 0 and pool.twap_tick[i] != pool.twap_tick[i - 1]:
            last_move = t
        since.append(min((t - last_move) / 60, SINCE_CAP_MIN) if last_move else SINCE_CAP_MIN)

    rows = []
    for i, t in enumerate(pool.ts):
        c0 = cex_close_at(cex, t)
        c5 = cex_close_at(cex, t - 300)
        c30 = cex_close_at(cex, t - 1800)
        if None in (c0, c5, c30) or i < s30:
            continue
        past = [cex_close_at(cex, t - 300 * j) for j in range(7)]
        if None in past:
            continue
        rets = np.diff(np.log(past[::-1]))
        tick = int(pool.twap_tick[i])
        p_pool = tick_to_price(tick)
        hs, hc = hour_features(int(t))
        row = {
            "ts": int(t),
            "base_tick": tick,
            "gap_bps": (c0 - p_pool) / p_pool * 1e4,
            "ret_5m": float(np.log(c0 / c5)),
            "ret_30m": float(np.log(c0 / c30)),
            "vol_30m": float(np.std(rets, ddof=1)),
            "pool_chg_30m": tick - int(pool.twap_tick[i - s30]),
            "mins_since_pool_move": float(since[i]),
            "hour_sin": hs,
            "hour_cos": hc,
        }
        end_t = t + h_steps * GRID
        if end_t in tick_at:  # label only when the end window is observed
            row["end_tick"] = int(tick_at[end_t])
            row["y_up"] = label(tick, row["end_tick"], k, "up")
            row["y_down"] = label(tick, row["end_tick"], k, "down")
        rows.append(row)
    df = pd.DataFrame(rows)
    assert all(f in df.columns for f in FEATURES)
    return df
```

**`model/base_rates.py`** prints the K × horizon table (n, up\_rate, down\_rate, event counts) from the fetched data and saves `data/base_rates.csv`. **`model/train_walkforward.py`** contains `fit`, `predict`, `purged_train_idx`, `choose_delta`, `block_bootstrap_bss`, `walk_forward`, `summarize`, `export` and `p_from_json` (the reference p the TypeScript keeper must match). Both files, plus `tests/test_model.py` and `tests/synthetic.py`, are in the code bundle. They are too long to repeat here, and the bundle is the copy to run.

**What to write in `docs/model-card.md`:** data sources and window (dates), label definition, features table above, model (L2 logistic, C = 0.5, standardized), folds and purging, δ grid and coverage floor, results with N, and limits: about 3 days of data, a thin pool where one trader can move the outcome, and hour-of-day features fitted on only 3 days (likely overfit; drop them if fold results swing).

## 7. Keeper (Node 22 + TypeScript + viem) — owner: Gokul, model parts: Dijo

The keeper is the only off-chain actor. It never holds user funds; it holds a **burner** key that is a predictor on PredictionLog and the keeper on AgentVault. Every trade still has to pass the vault's on-chain gates, so a compromised keeper can at worst make capped trades or stop trading. Built and tested in the bundle: `npm run build` clean, `npx vitest run` → **7/7 pass** (tick rounding, predHash vs Foundry, features parity vs Python on 3 timestamps, v0 rule, v1 parity to 1e-9 against a synthetic `model_v1.json`; the synthetic model was deleted afterwards).

### 7.1 Layout

| File | What it does |
| --- | --- |
| `src/config.ts` | `defineChain` id 177, env loading, ABIs from `../abi/*.json`, public + wallet clients. Throws on missing `LOG_ADDRESS` / `KEEPER_PRIVATE_KEY` (key not needed when `DRY_RUN=1`). |
| `src/data.ts` | `cexCandles()` (HashKey Global klines, 5m or 1m) and `poolTwapGrid()` (one `observe()` call at a single block: 10-min TWAP ticks on a 5-min grid for the last 6 h 35 min). |
| `src/features.ts` | `liveFeatures()` — the TypeScript twin of `model/features.py`. Same 8 features, same `meanTick` rounding, same 360-min cap. |
| `src/model.ts` | v0 BASELINE rule + its hash, v1 logistic loader (hash = keccak of the exact file bytes) and `pV1`. Abstain reasons 1 / 2 / 3. |
| `src/index.ts` | Loops: `cycle` every 10 min, `housekeeping` every 60 s, `postRef` every 2 min (only if a vault is set). Writes `evidence/keeper.log` and `evidence/commits.jsonl`. |
| `test/model.test.ts` + `test/features_fixture.json` | Parity tests (fixture is SYNTHETIC data, labelled as such inside the file). |
| `ecosystem.config.cjs` | pm2 app definition (no secrets in it). |

### 7.2 One cycle (every 10 min)

1. Fetch the last 20 CEX 5m candles and the pool TWAP grid in parallel. Any error → `features = null`.
2. `featuresHash = keccak256(JSON.stringify(features))`. If features are null → `abstain(featuresHash, 3)` (DATA\_STALE) and stop.
3. Decide per direction:
   - **v0 (default, BASELINE):** if |gap\_bps| < 10 → abstain both with reason 1; else commit UP and DOWN with `p = clamp(0.05 + 0.4·max(±gap,0)/100, 0.02, 0.6)`.
   - **v1 (picked by the operator with `MODEL=v1`, to be set only when `model/report.json` has `use_v1` true, so both directions pass the switch rule; the keeper does not check report.json itself; a failing direction ships with `delta = 1` and always abstains):** `p = σ(intercept + Σ coef·(x−mean)/scale)`; abstain with reason 2 when `|p − base_rate| < delta`.
4. For each commit: random 256-bit `nonce`, `predHash = keccak256(abi.encode(modelHash, featuresHash, pBps, horizon, dir, K, nonce))`, `simulateContract` → `writeContract` → wait for receipt. Append the reveal material (modelHash, featuresHash, the features themselves, nonce) to `evidence/commits.jsonl`. None of it is secret; it is published so anyone can call `reveal()`.
5. If the commit was UP and a vault is configured: post a fresh reference price, then `buy(latestId, params.tradeUsdt)`. The simulation runs every on-chain gate first; a revert is logged as **"buy refused (simulation)"** with the decoded error. That log line is demo material: it shows the gates working.

Housekeeping (every 60 s): if the vault position is open and `now ≥ closeAfter` → `close(1)`. Then walk prediction ids from the last unresolved one; any `OPEN` prediction past `committedAt + horizon + 15 s` gets `resolve(id)`. Ids are time-ordered, so the walk stops at the first one not yet due. `resolve` is permissionless, so a judge can also call it from Blockscout.

### 7.3 Parity rules (Dijo + Gokul together)

- Feature names and order live in exactly two places: `model/common.py: FEATURES` and `keeper/src/features.ts: FEATURES`. Change one → change both → regenerate the fixture → rerun both test suites.
- CEX close "at ts" = close of the last candle whose `openMs + 300000 ≤ ts·1000` (closed candles only, no peeking).
- `mins_since_pool_move` is capped at **360** in both. The keeper only sees 6 h 35 min of pool history, so an uncapped training value would be train/serve skew.
- `hour_sin/cos` use UTC hours from the chain timestamp.
- `modelHash` for v1 = keccak256 of the **raw bytes** of `model_v1.json` as written by `export()` (`sort_keys`, compact separators). Never reformat that file; the hash in `model_hash.txt`, in `docs/BACKTEST.md` and in every commit must match. Checked: TS and Python gave the same hash on the synthetic run.
- `V0_HASH` = keccak256 of the v0 spec string in `model.ts`. Put that string and its hash in `docs/model-card.md`.
- Regenerate `test/features_fixture.json` with the snippet in the bundle README whenever `features.py` changes.

### 7.4 Key code (full sources in the bundle)

TWAP rounding, shared by the contract, Python and TS:

```ts
export function meanTick(delta: bigint, window = 600): number {
  const w = BigInt(window);
  let q = delta / w;                       // BigInt truncates toward zero
  if (delta < 0n && delta % w !== 0n) q -= 1n; // floor, like Twap.meanTick
  return Number(q);
}
```

The commit hash (checked against `cast keccak $(cast abi-encode ...)` → `0xcabe5c5a…adb46` for the test vector):

```ts
const predHash = keccak256(encodeAbiParameters(
  [{type:"bytes32"},{type:"bytes32"},{type:"uint16"},{type:"uint32"},{type:"uint8"},{type:"uint16"},{type:"uint256"}],
  [MODEL_HASH, featuresHash, pBps, HORIZON, DIR[d.dir], K_TICKS, nonce]));
await send(LOG, logAbi, "commit", [predHash, pBps, HORIZON, DIR[d.dir], K_TICKS]);
```

Pool TWAP grid in one RPC call (pinned to one block so every point is consistent):

```ts
const points = (360 * 60 + 2100) / 300 + 600 / 300;            // 81 cumulatives -> 79 TWAP ticks
const agos = Array.from({ length: points + 1 }, (_, i) => (points - i) * 300);
const [cum] = await pub.readContract({ address: POOL, abi: poolAbi, functionName: "observe", args: [agos], blockNumber: block.number });
for (let i = 2; i < cum.length; i++) ticks.push(meanTick(cum[i] - cum[i - 2]));
```

If `observe` reverts with `OLD` (cardinality too small for 6.6 h back), drop the history to what the pool supports and lower `SINCE_CAP_MIN` **in both Python and TS**. The pool held about 3 days when checked, so 6.6 h is fine. UNVERIFIED until Gokul runs the fork test.

### 7.5 Run it on the Azure VM (hsk-agent, <vm-ip>)

```bash
ssh -i hsk-agent_key.pem azureuser@<vm-ip>
sudo npm i -g pm2
git clone https://github.com/<team>/alphaproof && cd alphaproof/keeper
npm ci && npm run build && npx vitest run
cp .env.example .env && chmod 600 .env && nano .env   # paste burner key + deployed addresses
npm run dry                                          # DRY_RUN=1, one cycle, prints what it would send
pm2 start ecosystem.config.cjs && pm2 save && pm2 startup   # follow the printed sudo line
pm2 logs alphaproof-keeper --lines 50
```

`.env` keys (names only; values never in git, chat or screenshots): `HSK_MAINNET_RPC`, `KEEPER_PRIVATE_KEY`, `LOG_ADDRESS`, `VAULT_ADDRESS` (blank until the vault is deployed and funded), `POOL_ADDRESS`, `MODEL` (`v0`), `HORIZON` (1800), `K_TICKS` (10), `DRY_RUN`.

The RPC returned 403 to Python's default user agent. viem sends its own UA. If the VM also gets 403, set `HSK_MAINNET_RPC` to another endpoint from the HashKey docs and note it in `docs/PROOF.md`.

Gas: each cycle sends 1–2 txs (commit/abstain), plus resolves, plus `postRef` every 2 min while the vault is live. Fund the burner with a few HSK and check `pm2 logs` for `gasUsed` after the first hour.

### 7.6 Keeper checklist

- [ ] `npx vitest run` 7/7 on the VM (after Dijo exports the real `model_v1.json`, the v1 parity test runs instead of skipping)
- [ ] `npm run dry` prints features with no `null`, and a sensible `gap_bps`
- [ ] First live commit tx hash pasted into `docs/PROOF.md` (label LIVE)
- [ ] First `resolve` tx after 30 min (label LIVE)
- [ ] One `buy refused` log line with the decoded error, screenshot for the video
- [ ] `pm2 save` done; reboot test optional

## 8. Web (Next.js 14 on Vercel) — owner: Divesh

One small Next.js app with three pages and one server route. It holds no keys and cannot send transactions. Built in the bundle: `npm run build` clean (pages \~185 KB first load), `npx vitest run` → **4/4 pass** (outcome rule incl. the exactly-K edge, Brier, floor rounding, chat parser). Smoke-tested with `next start`: pages return 200, the proxy refuses write methods, and an unreachable upstream returns a clean 502 JSON error.

### 8.1 Layout

| Path | What it does |
| --- | --- |
| `app/page.tsx` | Landing: one-line pitch, live scoreboard from `scoreboard()`, how it works in 4 steps, model labels, contract links. Every block carries a LIVE / BASELINE / BACKTEST / NOT LIVE YET tag. |
| `app/verify/page.tsx` | "Run verification" button → `lib/verify.ts` → MATCH/MISMATCH banner, recomputed-vs-`scoreboard()` table, and a per-prediction table with ✓/✗ per check and a Blockscout link per commit. |
| `app/agent/page.tsx` | Chat console + quick buttons (`status`, `last prediction`, `limits`, `buy 50 usdt`, `buy 5 usdt`, `withdraw everything`). |
| `app/api/rpc/route.ts` | Read-only JSON-RPC proxy. Allows only `eth_chainId`, `eth_blockNumber`, `eth_call`, `eth_getLogs`, `eth_getBlockByNumber`, `eth_estimateGas`; max 20 per batch; sets a UA (the RPC 403s unknown UAs); 502 JSON on upstream failure. Also sidesteps browser CORS, which is UNVERIFIED for `mainnet.hsk.xyz`. |
| `lib/chain.ts` | Chain def, viem client pointed at `/api/rpc`, ABIs, env addresses, `scoreboard()` helper. |
| `lib/verify.ts` | Recompute logic (below). |
| `lib/chat.ts` | Intent parser + answers + revert-name → plain-English map. |
| `lib/abi/*.json` | Copied from `../abi` by `npm run copy-abi` (runs before `dev` and `build`). |

### 8.2 What /verify recomputes

1. Pull `PredictionCommitted`, `PredictionResolved`, `PredictionRevealed`, `PredictionVoid` from `NEXT_PUBLIC_DEPLOY_BLOCK` to latest, **4,000 blocks per `eth_getLogs`** (`CHUNK` in `lib/verify.ts`; lower it if the RPC caps the range lower). HSK makes \~1 block/2 s (UNVERIFIED), so 12 h is \~21,600 blocks, about 6 calls per event.
2. For every resolved prediction, recompute with the contract's own rules and compare with the event:
   - outcome: UP hits iff `endTick − baseTick > K`, DOWN iff `baseTick − endTick > K` (strict, so exactly K is a miss);
   - `brier1e8 = (pBps − 10000·o)²`.
3. **Deep check** (last 10 resolutions): `eth_call observe([600, 0])` on the pool **at the resolve block**, floor-divide by 600, compare with the stored `endTick`. If the RPC does not serve historical state, the cell shows "skipped" and the page says why.
4. Sum resolved / hits / brier and compare with `scoreboard()` → MATCH or MISMATCH.
5. Show which model made each call from the reveal: `NEXT_PUBLIC_V0_HASH` → "v0 BASELINE", `NEXT_PUBLIC_V1_HASH` → "v1", otherwise "not revealed". Also shows an in-sample climatology Brier, labelled "reference only".

### 8.3 /agent intents (rule-based, no LLM, by design)

| You type | What happens | Tag |
| --- | --- | --- |
| `status`, `score`, `brier` | Reads `scoreboard()`; prints hit rate and mean Brier with "small sample, not evidence of skill". | LIVE |
| `last prediction`, `why` | Reads `getPrediction(count−1)`. | LIVE |
| `limits`, `params`, `rules` | Reads vault `params()` in human units. | LIVE |
| `position` | Reads vault `position()`. | LIVE |
| `buy N usdt` | `simulateContract(buy(latestId, N·1e6))` **from the keeper address**. Accept → "would ACCEPT, nothing sent". Revert → the error name plus a plain-English reason. | SIMULATED |
| `withdraw everything`, `pause` | Same simulation from the keeper → `OwnableUnauthorizedAccount` → "only the owner can do that; the agent cannot". | SIMULATED |
| anything else | "Type help". | INFO |

The refusal demo for the video: `buy 50 usdt` → `OverTradeCap` (50 USDT is above `params.tradeUsdt` and the 10 USDT hard cap fixed at deploy; `OverHardLimit` only fires in `setParams`). `buy 5 usdt` with no fresh UP call → `PredNotFresh` or `PredNotUp`. `withdraw everything` → owner-only. That is three refusals in 20 seconds, each decoded from the real contract.

### 8.4 Deploy on Vercel

```bash
cd web && cp .env.example .env.local   # fill public addresses after Gokul deploys
npm i && npm run dev                   # http://localhost:3000
npx vitest run && npm run build
```

In Vercel: New Project → import the GitHub repo → **Root Directory = `web`** (it still sees `../abi`, which `copy-abi` needs) → add env vars → Deploy.

| Env var | Value |
| --- | --- |
| `NEXT_PUBLIC_LOG_ADDRESS`, `NEXT_PUBLIC_VAULT_ADDRESS`, `NEXT_PUBLIC_KEEPER_ADDRESS` | From the deploy output (public). Leave the vault blank until it is live; the UI then shows NOT LIVE YET. |
| `NEXT_PUBLIC_DEPLOY_BLOCK` | Block of the PredictionLog deploy tx (keeps /verify fast). |
| `NEXT_PUBLIC_V0_HASH`, `NEXT_PUBLIC_V1_HASH` | `V0_HASH` from `keeper/src/model.ts` (print it with `node -e` after build) and `model/model_hash.txt`. |
| `NEXT_PUBLIC_REPO_URL` | GitHub URL. |
| `HSK_RPC_UPSTREAM` | Server-only. `https://mainnet.hsk.xyz` unless Vercel's IPs get 403. |

Changing a `NEXT_PUBLIC_*` value needs a redeploy (it is baked in at build).

### 8.5 Web checklist

- [ ] Vercel URL loads; scoreboard shows real numbers (LIVE tag) or NOT LIVE YET, never zeros pretending to be live
- [ ] /verify shows MATCH on mainnet with at least 1 resolved prediction; screenshot for PROOF.md
- [ ] Deep check shows ✓ or "skipped" (note which in PROOF.md)
- [ ] /agent `buy 50 usdt` shows `OverTradeCap`; screen-record it
- [ ] Mobile width check (judges open links on phones)
- [ ] No profit, APY or "alpha" wording anywhere on the site

## 9. Docs, proof, video and submission — owner: Divesh

Templates for every file below are already written in the bundle (`README.md` + `docs/`). Fill the `<placeholders>`; do not add claims that are not backed by a link.

### 9.1 Repo docs

| File | Purpose | Fill from |
| --- | --- | --- |
| `README.md` | Pitch, status table with labels, repo map, quick start, team, credits, safety | Deploy output, Vercel URL |
| `docs/JUDGE.md` | 5-minute path: site → /verify → /agent refusal → Blockscout commit + reveal → resolve it yourself | PROOF.md links |
| `docs/ARCHITECTURE.md` | ASCII diagram, contract rules, keeper loop | Done; check params match deploy |
| `docs/THREAT.md` | 9 threats with mitigation and residual risk | Done |
| `docs/AI_USAGE.md` | No LLM in the decision path; AI assistants used for drafting, reviewed by the team | Add any other tools you used |
| `docs/model-card.md` | Task, v0 spec + hash, v1, features, data window, evaluation, switch rule, limitations | Dijo, after the backtest |
| `docs/BACKTEST.md` | Written by `train_walkforward.py` | Dijo (never hand-edit numbers) |
| `docs/PROOF.md` | Timestamped evidence table, each row LIVE / BACKTEST / BASELINE / NOT LIVE YET | Everyone, as it happens |
| `docs/decisions.md` | Frozen H, K, live model, vault params | Dijo + Gokul at the gates |
| `docs/ROADMAP.md` | Clearly NOT LIVE YET items | Done |

### 9.2 Demo video (target 2:30, hard stop 3:00; host on Google Drive or Loom with public view; no YouTube per the brief)

| Time | Screen | Voice-over (say it in your own words) |
| --- | --- | --- |
| 0:00–0:15 | Landing page | "AI trading agents ask you to trust a track record you cannot check. AlphaProof puts every call on HSK Chain before the market answers." |
| 0:15–0:45 | Blockscout: a `PredictionCommitted` tx, then its reveal | "Every 10 minutes the agent commits a probability plus a hash of its model, features and a nonce. Later it reveals; the contract checks the hash." |
| 0:45–1:10 | Blockscout: call `resolve(id)` live, show `PredictionResolved` | "Anyone can resolve. The contract reads the HSKSwap TWAP, decides hit or miss, and stores a Brier score. Abstains are logged too, so silence is visible." |
| 1:10–1:40 | /verify → Run → MATCH | "You don't have to trust our dashboard. This page recomputes every score in your browser from events and pool state." |
| 1:40–2:10 | /agent: `buy 50 usdt` → OverTradeCap, `withdraw everything` → owner-only | "Trades only go through a vault. Size, cooldown, loss cap, price-manipulation and slippage checks are enforced by the contract, so even our own agent gets refused." |
| 2:10–2:30 | model-card / BACKTEST table | "Live calls use a labelled baseline. The ML model only goes live if the walk-forward backtest beats climatology with a confidence interval above zero, in both directions. Here's the result. No performance claims, just a record you can check." |

Record at 1080p, browser zoom 125%, hide bookmarks and wallet extensions, no keys or `.env` on screen. Do one dry run, then record. Captions optional.

### 9.3 DoraHacks BUIDL fields (drafts)

- **Name:** AlphaProof
- **Tagline (≤ 80 chars):** An AI trading agent that commits every call on HSK Chain before the market answers
- **Track:** Track 1, AI Agent Trading
- **Description:** problem (unverifiable agent track records) → what it does (commit → resolve → Brier on-chain; gated vault on HSKSwap; browser-side verification) → what is LIVE now (copy the README status table) → what is BACKTEST or BASELINE → what is NOT LIVE YET (roadmap). End with the JUDGE.md link.
- **Links:** GitHub, Vercel URL, video, both contract addresses on Blockscout, PROOF.md.
- **Tech:** Solidity 0.8.24, Foundry, OpenZeppelin, HSKSwap (Uniswap V3 fork), Python/scikit-learn, Node/viem, Next.js, Vercel, Azure VM.
- **Team:** three names and roles as in README.

### 9.4 X posts (drafts only; nobody posts without the team agreeing)

1. "We built AlphaProof for #HSKChain Seoul: an AI trading agent that commits every prediction on-chain before the outcome, scores itself with the HSKSwap TWAP, and can only trade inside contract-enforced limits. Verify it yourself: \<link>"
2. "Try to make our agent break its rules: \<link>/agent → 'buy 50 usdt'. The vault contract says no."

No profit, APY, returns or "alpha" wording. No price predictions as marketing.

### 9.5 QA and pre-submit checklist (run at 05:15 IST)

- [ ] `git grep -nE "PRIVATE_KEY=0x|[0-9a-f]{64}"` returns no secrets; `.env` files are in `.gitignore` and not in history
- [ ] `forge test`, `pytest`, keeper `vitest`, web `vitest` all green on a fresh clone
- [ ] Both contracts verified on Blockscout (source visible, revert reasons decoded)
- [ ] Keeper running under pm2 for ≥ 2 h; `pm2 logs` has no repeating error
- [ ] At least one resolved prediction and /verify MATCH
- [ ] Every number on the site, README and video has a label and a link
- [ ] Search the repo and site for "profit", "APY", "alpha", "guaranteed" → none (the product name is the only exception)
- [ ] UNVERIFIED facts are marked as such
- [ ] Video link opens in an incognito window
- [ ] DoraHacks BUIDL submitted, then reopened to check every link works

## 10. Timeline, gates, cut rules, risks and open items

All times IST, starting Dec 2 at 21:30. Internal submit is **06:00 Dec 3**; the hard deadline is **09:30 IST (13:00 KST)**. The 3.5 h between them is buffer, not build time.

### 10.1 Timeline

| IST | Gokul (contracts, deploy, keeper) | Dijo (model, data, backtest) | Divesh (web, docs, video, submission) |
| --- | --- | --- | --- |
| 21:30–22:15 | Unzip bundle, `forge test` locally, then `FORK=1` fork tests against mainnet | `fetch_data.py` (CEX 5m + pool grid \~3 days); `base_rates.py` | Create repo, push bundle, Vercel project with Root = `web` |
| 22:15–23:00 | Make burner owner + keeper keys, fund with a little HSK; deploy PredictionLog (vault off: `DEPLOY_VAULT=false`); verify on Blockscout | **Gate G1** with Gokul: freeze H, K in `decisions.md` | Set `NEXT_PUBLIC_LOG_ADDRESS` + deploy block; site shows LIVE scoreboard (zeros are fine, labelled) |
| 23:00–00:00 | Keeper on VM: `npm run dry`, then pm2 with `MODEL=v0` → first LIVE commit/abstain | `train_walkforward.py` → BACKTEST.md, model\_v1.json, parity fixture; run keeper v1 parity test | Fill README, JUDGE, ARCHITECTURE; start PROOF.md |
| 00:00–01:00 | **Gate G2**: first `resolve` lands (30 min after first commit). Then deploy AgentVault, fund with ≤ 10 USDT + a little WHSK | **Gate G3**: switch rule → v1 or stay v0; write model-card | /verify on mainnet; /agent wired to vault |
| 01:00–02:30 | Vault live in keeper (`VAULT_ADDRESS`), watch for a gated buy or a logged refusal | Reference poster sanity: compare `postRef` values with the exchange | Video dry run once there is a resolve + a refusal |
| 02:30–04:00 | Keep it running; fix only real bugs | If v1 chosen: restart keeper with `MODEL=v1`, note the time in PROOF.md | Record video; DoraHacks draft |
| 04:00–05:15 | Freeze code. Tag `v1.0` | Freeze | Fill PROOF.md links; X drafts |
| 05:15–06:00 | QA checklist (9.5) together, then **submit** |  |  |
| 06:00–09:30 | Buffer: keeper keeps logging; update PROOF.md counts once at \~08:30; edit the BUIDL only if a link broke |  |  |

Sleep in shifts if you can: the keeper does not need anyone awake once G2 passes.

### 10.2 Gates and cut rules

| Gate | By | Pass condition | If it fails, cut to |
| --- | --- | --- | --- |
| G0 | 22:15 | Bundle builds and tests pass on Gokul's laptop | Fix compile only; no new features |
| G1 | 23:00 | H and K frozen with base rates in a sane range (roughly 10–40% per direction) | Use H 1800 / K 10 anyway and say so in decisions.md |
| G2 | 00:30 | PredictionLog LIVE, first commit and first resolve on mainnet | Testnet 133 deploy, labelled TESTNET everywhere; the record is the product, so this is the one gate not to miss |
| G3 | 01:00 | Backtest finished | Ship v0 BASELINE only; v1 stays BACKTEST (or is dropped) |
| G4 | 01:30 | Vault deployed, funded, refusal demonstrable | Ship without the vault: label it NOT LIVE YET; the /agent refusal demo then uses a testnet vault or is cut |
| G5 | 04:00 | Video recorded | Screen recording of the site with voice-over, one take |
| G6 | 05:45 | Checklist 9.5 done | Submit anyway at 06:00 with what is LIVE; fix links before 09:30 |

Cut order if time runs short: v1 model → vault buys (keep refusals) → deep TWAP check on /verify → landing polish. Never cut: PredictionLog live, resolve working, /verify MATCH, labels, no-secrets check.

### 10.3 Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| RPC 403 / rate limits from VM or Vercel | Medium | Keeper or site down | Custom UA already set; keep a second RPC URL ready; proxy returns clean errors |
| `observe` reverts OLD for the 6.6 h grid | Low (pool held \~3 days) | Keeper features null → abstains only | Lower `SINCE_CAP_MIN` in both Python and TS, regenerate fixture |
| Pool barely moves (≈ 2 swaps / 3 h) | High | Most predictions MISS; few UP calls; few trades | Expected; that is why abstains, base rates and Brier vs climatology are shown. Do not lower K to manufacture hits |
| Vault gates refuse every buy | High | No live trade | Refusals are the demo. A real buy is a bonus |
| Slippage on a thin pool | Medium | Loss within caps | 5 USDT trades, 100 bps max slippage, 3 USDT daily loss cap |
| HashKey Global klines limit is 100, not 1000 | Medium | Fetch slower | `fetch_data.py` pages with `endTime`; set limit to 100 if errors |
| Train/serve skew | Low | Wrong live p | Parity tests (features + v1) must pass before `MODEL=v1` |
| Leaked key | Low | Burner funds lost | Burner only, chmod 600 `.env`, secret grep before every push |
| Over-claiming | Medium | Judge trust | Labels everywhere; banned-word grep; UNVERIFIED tags |

### 10.4 Open items (UNVERIFIED until someone checks)

- Fork tests against live mainnet state (Gokul, G0).
- Whether `mainnet.hsk.xyz` serves historical state for `eth_call` at old blocks (decides ✓ vs "skipped" on the /verify deep check).
- `eth_getLogs` max block range on the public RPC (4,000 assumed).
- Browser CORS on the RPC (irrelevant while the proxy is used).
- HSK block time (\~2 s assumed, only affects /verify speed estimates).
- HashKey Global klines max `limit` (docs say 100 in one place and 1000 in another).
- Blockscout source verification flow for HSK (command in section 5; fall back to the web form with flattened source).
- The hackathon's exact video length limit and submission fields: re-check on the DoraHacks page before 05:15.

### 10.5 Code bundle

`alphaproof-code.zip` (sent in chat) holds everything in this doc, building and tested: `contracts/` (46 tests), `model/` (5 tests), `keeper/` (7 tests), `web/` (4 tests), `abi/`, `README.md`, `docs/` templates. Build outputs, `node_modules` and `lib/` are excluded: run `forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts@v5.1.0 --no-commit` (or `git submodule update --init`) in `contracts/`, and `npm ci` / `npm i` in `keeper/` and `web/`.
