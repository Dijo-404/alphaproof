// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IPool} from "./interfaces/IPool.sol";
import {IRouter} from "./interfaces/IRouter.sol";
import {Twap} from "./libraries/Twap.sol";
import {PredictionLog} from "./PredictionLog.sol";

contract AgentVault is Ownable2Step, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    struct Params {
        uint128 tradeUsdt;
        uint32 cooldown;
        uint16 minPBps;
        uint16 stopTicks;
        uint16 maxSlipBps;
        uint16 maxTwapDevTicks;
        uint16 maxRefDevBps;
        uint32 refMaxAge;
        uint128 dailyLossCapUsdt;
        uint8 maxTradesPerDay;
    }

    struct Position {
        bool open;
        uint256 predId;
        uint256 whsk;
        uint256 usdtIn;
        int24 entryTick;
        uint40 openedAt;
        uint40 closeAfter;
    }

    uint32 public constant TWAP_WINDOW = 600;
    uint32 public constant MAX_PRED_AGE = 300;
    uint24 public constant FEE = 3000;
    uint16 public constant MAX_REF_DEV_BPS_LIMIT = 2000;

    PredictionLog public immutable log;
    IRouter public immutable router;
    IPool public immutable pool;
    IERC20 public immutable whsk;
    IERC20 public immutable usdt;
    uint128 public immutable HARD_MAX_TRADE_USDT;
    uint16 public immutable HARD_MAX_SLIP_BPS;
    uint16 public immutable HARD_MAX_DEV_TICKS;

    address public keeper;
    Params public params;
    Position public position;

    uint128 public refPrice1e6;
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
        router = IRouter(router_);
        pool = IPool(pool_);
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

    function postRef(uint128 priceUsdt1e6, uint64 ts) external onlyKeeper {
        if (priceUsdt1e6 == 0 || ts > block.timestamp) revert BadRef();
        refPrice1e6 = priceUsdt1e6;
        refTs = ts;
        emit RefPosted(priceUsdt1e6, ts);
    }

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

    function close(uint8 reason) external onlyKeeper nonReentrant {
        _close(reason);
    }

    function triggerStop() external nonReentrant {
        if (!position.open) revert NoPosition();
        int24 twapTick = Twap.tickBetween(pool, 0, TWAP_WINDOW);
        int24 entry = position.entryTick;
        if (int256(twapTick) > int256(entry) - int256(uint256(params.stopTicks))) revert StopNotHit();
        emit StopTriggered(msg.sender, twapTick, entry);
        _close(2);
    }

    function spotPrice1e6(uint160 sqrtP) public pure returns (uint256) {
        uint256 s = uint256(sqrtP);
        return Math.mulDiv(Math.mulDiv(s, s, 1 << 64), 1e18, 1 << 128);
    }

    function currentSpot1e6() external view returns (uint256) {
        (uint160 sqrtP,,,,,,) = pool.slot0();
        return spotPrice1e6(sqrtP);
    }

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
            IRouter.ExactInputSingleParams({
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
