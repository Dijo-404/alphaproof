// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {AgentVault} from "../src/AgentVault.sol";
import {PredictionLog} from "../src/PredictionLog.sol";
import {MockPool, MockRouter, MockToken} from "./mocks/Mocks.sol";

contract AgentVaultTest is Test {
    int24 internal constant TICK = -301_534;
    uint256 internal constant PRICE = 80_400;
    uint128 internal constant HARD_TRADE = 10_000_000;
    uint16 internal constant HARD_SLIP = 100;
    uint16 internal constant HARD_DEV = 50;
    uint256 internal constant TRADE = 5_000_000;

    event TradeExecuted(
        uint256 indexed predId, uint8 side, uint256 amountIn, uint256 amountOut, int24 spotTick, int24 twapTick
    );
    event PositionClosed(uint256 indexed predId, uint8 reason, uint256 usdtOut, int256 pnlUsdt);
    event StopTriggered(address indexed by, int24 twapTick, int24 entryTick);

    MockToken internal whsk;
    MockToken internal usdt;
    MockPool internal pool;
    MockRouter internal router;
    PredictionLog internal preds;
    AgentVault internal vault;
    address internal keeper = makeAddr("keeper");

    function setUp() public {
        whsk = new MockToken("WHSK", 18);
        usdt = new MockToken("USDT", 6);
        vm.warp(1_700_000_000);
        pool = new MockPool(address(whsk), address(usdt), TICK, _sqrtPrice(PRICE));
        vm.warp(block.timestamp + 600);
        router = new MockRouter(address(usdt), PRICE);
        preds = new PredictionLog(address(pool), address(this));
        vault = new AgentVault(
            address(this),
            keeper,
            address(preds),
            address(router),
            address(pool),
            address(whsk),
            address(usdt),
            HARD_TRADE,
            HARD_SLIP,
            HARD_DEV
        );
        preds.setPredictor(keeper, true);
        vault.setParams(_params());
        usdt.mint(address(vault), 1_000_000_000);
    }

    function test_buy_close_round_trip() public {
        uint256 id = _open(PRICE);
        (bool open,, uint256 held, uint256 spent, int24 entry,,) = vault.position();
        assertTrue(open);
        assertEq(spent, PRICE);
        assertEq(held, 1e18);
        assertEq(int256(entry), int256(TICK));
        assertEq(whsk.balanceOf(address(vault)), held);
        assertEq(whsk.balanceOf(address(router)), 0);
        assertEq(usdt.balanceOf(address(router)), PRICE);

        uint256 usdtBefore = usdt.balanceOf(address(vault));
        vm.expectEmit(true, false, false, true, address(vault));
        emit TradeExecuted(id, 1, held, PRICE, TICK, TICK);
        vm.expectEmit(true, false, false, true, address(vault));
        emit PositionClosed(id, 1, PRICE, 0);
        vm.prank(keeper);
        vault.close(1);

        (open,,,,,,) = vault.position();
        assertFalse(open);
        assertEq(whsk.balanceOf(address(vault)), 0);
        assertEq(usdt.balanceOf(address(vault)), usdtBefore + PRICE);
    }

    function test_price_helper_matches_pool_spot() public view {
        uint160 sqrtP = _sqrtPrice(PRICE);
        (uint160 poolSqrt,,,,,,) = pool.slot0();
        assertEq(poolSqrt, sqrtP);
        assertApproxEqAbs(vault.spotPrice1e6(sqrtP), PRICE, 1);
        assertApproxEqAbs(vault.currentSpot1e6(), PRICE, 1);
    }

    function test_over_trade_cap() public {
        vm.startPrank(keeper);
        vm.expectRevert(AgentVault.OverTradeCap.selector);
        vault.buy(0, 0);
        vm.expectRevert(AgentVault.OverTradeCap.selector);
        vault.buy(0, TRADE + 1);
        vm.stopPrank();

        AgentVault.Params memory p = _params();
        p.tradeUsdt = HARD_TRADE;
        vault.setParams(p);
        vm.prank(keeper);
        vm.expectRevert(AgentVault.OverTradeCap.selector);
        vault.buy(0, uint256(HARD_TRADE) + 1);
    }

    function test_cooldown() public {
        AgentVault.Params memory p = _params();
        p.cooldown = 100;
        vault.setParams(p);
        _open(PRICE);
        vm.prank(keeper);
        vm.expectRevert(AgentVault.Cooldown.selector);
        vault.buy(0, PRICE);
    }

    function test_daily_loss_cap() public {
        AgentVault.Params memory p = _params();
        p.dailyLossCapUsdt = 1;
        vault.setParams(p);
        _open(TRADE);
        vm.prank(keeper);
        vault.close(1);
        assertEq(vault.lossToday(), 1);
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vm.expectRevert(AgentVault.DailyLossCap.selector);
        vault.buy(id, TRADE);
    }

    function test_too_many_trades() public {
        AgentVault.Params memory p = _params();
        p.maxTradesPerDay = 1;
        vault.setParams(p);
        _open(PRICE);
        vm.prank(keeper);
        vm.expectRevert(AgentVault.TooManyTrades.selector);
        vault.buy(0, PRICE);
    }

    function test_position_open() public {
        uint256 id = _open(PRICE);
        vm.prank(keeper);
        vm.expectRevert(AgentVault.PositionOpen.selector);
        vault.buy(id, PRICE);
    }

    function test_pred_not_open() public {
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        vm.warp(block.timestamp + 900);
        pool.setOldest(block.timestamp);
        preds.resolve(id);
        assertEq(uint8(preds.getPrediction(id).status), uint8(PredictionLog.Status.VOID));
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vm.expectRevert(AgentVault.PredNotOpen.selector);
        vault.buy(id, PRICE);
    }

    function test_pred_not_up() public {
        uint256 id = _commit(PredictionLog.Dir.DOWN, 7000);
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vm.expectRevert(AgentVault.PredNotUp.selector);
        vault.buy(id, PRICE);
    }

    function test_pred_below_min_p() public {
        uint256 id = _commit(PredictionLog.Dir.UP, 1999);
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vm.expectRevert(AgentVault.PredBelowMinP.selector);
        vault.buy(id, PRICE);
    }

    function test_predictor_not_allowed() public {
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        preds.setPredictor(keeper, false);
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vm.expectRevert(AgentVault.PredictorNotAllowed.selector);
        vault.buy(id, PRICE);
    }

    function test_pred_not_fresh() public {
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        _ref(uint128(PRICE));
        vm.warp(block.timestamp + 301);
        vm.prank(keeper);
        vm.expectRevert(AgentVault.PredNotFresh.selector);
        vault.buy(id, PRICE);
    }

    function test_twap_deviation() public {
        pool.setTick(TICK + 31);
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vm.expectRevert(AgentVault.TwapDeviation.selector);
        vault.buy(id, PRICE);
    }

    function test_ref_stale() public {
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        vm.prank(keeper);
        vm.expectRevert(AgentVault.RefStale.selector);
        vault.buy(id, PRICE);

        AgentVault.Params memory p = _params();
        p.refMaxAge = 10;
        vault.setParams(p);
        _ref(uint128(PRICE));
        vm.warp(block.timestamp + 11);
        vm.prank(keeper);
        vm.expectRevert(AgentVault.RefStale.selector);
        vault.buy(id, PRICE);
    }

    function test_ref_deviation() public {
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        _ref(160_800);
        vm.prank(keeper);
        vm.expectRevert(AgentVault.RefDeviation.selector);
        vault.buy(id, PRICE);
    }

    function test_too_little_received() public {
        router.setImpact(500);
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vm.expectRevert(bytes("Too little received"));
        vault.buy(id, PRICE);
    }

    function test_post_trade_deviation() public {
        router.setTickMove(pool, 101);
        uint256 id = _commit(PredictionLog.Dir.UP, 7000);
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vm.expectRevert(AgentVault.PostTradeDeviation.selector);
        vault.buy(id, PRICE);
        (bool open,,,,,,) = vault.position();
        assertFalse(open);
    }

    function test_enforced_pause() public {
        vault.pause();
        vm.prank(keeper);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        vault.buy(0, PRICE);
    }

    function test_over_hard_limit() public {
        AgentVault.Params memory p = _params();
        p.tradeUsdt = HARD_TRADE + 1;
        vm.expectRevert(AgentVault.OverHardLimit.selector);
        vault.setParams(p);

        p = _params();
        p.maxSlipBps = HARD_SLIP + 1;
        vm.expectRevert(AgentVault.OverHardLimit.selector);
        vault.setParams(p);

        p = _params();
        p.maxTwapDevTicks = HARD_DEV + 1;
        vm.expectRevert(AgentVault.OverHardLimit.selector);
        vault.setParams(p);

        p = _params();
        p.maxRefDevBps = vault.MAX_REF_DEV_BPS_LIMIT() + 1;
        vm.expectRevert(AgentVault.OverHardLimit.selector);
        vault.setParams(p);
    }

    function test_roles() public {
        vm.startPrank(keeper);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, keeper));
        vault.withdraw(address(usdt), keeper, 1);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, keeper));
        vault.setParams(_params());
        vm.stopPrank();

        address stranger = makeAddr("stranger");
        vm.startPrank(stranger);
        vm.expectRevert(AgentVault.NotKeeper.selector);
        vault.buy(0, PRICE);
        vm.expectRevert(AgentVault.NotKeeper.selector);
        vault.close(1);
        vm.expectRevert(AgentVault.NotKeeper.selector);
        vault.postRef(uint128(PRICE), uint64(block.timestamp));
        vm.stopPrank();

        address to = makeAddr("to");
        uint256 bal = usdt.balanceOf(address(vault));
        vault.withdraw(address(usdt), to, 1_000_000);
        assertEq(usdt.balanceOf(to), 1_000_000);
        assertEq(usdt.balanceOf(address(vault)), bal - 1_000_000);
    }

    function test_bad_ref() public {
        vm.startPrank(keeper);
        vm.expectRevert(AgentVault.BadRef.selector);
        vault.postRef(0, uint64(block.timestamp));
        vm.expectRevert(AgentVault.BadRef.selector);
        vault.postRef(uint128(PRICE), uint64(block.timestamp + 1));
        vm.stopPrank();
    }

    function test_close_while_paused() public {
        _open(PRICE);
        vault.pause();
        assertTrue(vault.paused());
        uint256 usdtBefore = usdt.balanceOf(address(vault));
        vm.prank(keeper);
        vault.close(3);
        (bool open,,,,,,) = vault.position();
        assertFalse(open);
        assertEq(usdt.balanceOf(address(vault)), usdtBefore + PRICE);
    }

    function test_trigger_stop() public {
        uint256 id = _open(PRICE);
        address anon = makeAddr("anon");
        vm.prank(anon);
        vm.expectRevert(AgentVault.StopNotHit.selector);
        vault.triggerStop();

        int24 exitTick = TICK - 100;
        pool.setTick(exitTick);
        vm.warp(block.timestamp + 600);
        vm.expectEmit(true, false, false, true, address(vault));
        emit StopTriggered(anon, exitTick, TICK);
        vm.expectEmit(true, false, false, true, address(vault));
        emit TradeExecuted(id, 1, 1e18, PRICE, exitTick, exitTick);
        vm.expectEmit(true, false, false, true, address(vault));
        emit PositionClosed(id, 2, PRICE, 0);
        vm.prank(anon);
        vault.triggerStop();
        (bool open,,,,,,) = vault.position();
        assertFalse(open);
    }

    function test_renounce_disabled() public {
        vm.expectRevert(AgentVault.RenounceDisabled.selector);
        vault.renounceOwnership();
    }

    function _params() internal pure returns (AgentVault.Params memory) {
        return AgentVault.Params({
            tradeUsdt: uint128(TRADE),
            cooldown: 0,
            minPBps: 2000,
            stopTicks: 100,
            maxSlipBps: 100,
            maxTwapDevTicks: 30,
            maxRefDevBps: 150,
            refMaxAge: 600,
            dailyLossCapUsdt: 3_000_000,
            maxTradesPerDay: 6
        });
    }

    function _sqrtPrice(uint256 price1e6) internal pure returns (uint160) {
        return uint160(Math.sqrt(Math.mulDiv(price1e6, uint256(1) << 192, 1e18)));
    }

    function _commit(PredictionLog.Dir dir, uint16 pBps) internal returns (uint256 id) {
        vm.prank(keeper);
        id = preds.commit(keccak256("pred"), pBps, 900, dir, 10);
    }

    function _ref(uint128 price) internal {
        vm.prank(keeper);
        vault.postRef(price, uint64(block.timestamp));
    }

    function _open(uint256 usdtIn) internal returns (uint256 id) {
        id = _commit(PredictionLog.Dir.UP, 7000);
        _ref(uint128(PRICE));
        vm.prank(keeper);
        vault.buy(id, usdtIn);
    }
}
