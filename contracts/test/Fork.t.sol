// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AgentVault} from "../src/AgentVault.sol";
import {IPool} from "../src/interfaces/IPool.sol";
import {PredictionLog} from "../src/PredictionLog.sol";

contract ForkTest is Test {
    address constant POOL = 0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC;
    address constant ROUTER = 0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3;
    address constant WHSK = 0xB210D2120d57b758EE163cFfb43e73728c471Cf1;
    address constant USDT = 0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029;

    uint256 constant TWO_USDT = 2e6;

    IPool internal pool;
    PredictionLog internal plog;
    AgentVault internal vault;
    address internal keeper;

    function setUp() public {
        if (!vm.envOr("FORK", false)) return;
        vm.createSelectFork(vm.envString("HSK_MAINNET_RPC"));
        pool = IPool(POOL);
        keeper = makeAddr("keeper");
        plog = new PredictionLog(POOL, address(this));
        plog.setPredictor(keeper, true);
        vault = new AgentVault(address(this), keeper, address(plog), ROUTER, POOL, WHSK, USDT, 10e6, 10_000, 10_000);
        vault.setParams(
            AgentVault.Params({
                tradeUsdt: uint128(TWO_USDT),
                cooldown: 0,
                minPBps: 5_000,
                stopTicks: 100,
                maxSlipBps: 5_000,
                maxTwapDevTicks: 10_000,
                maxRefDevBps: 500,
                refMaxAge: 600,
                dailyLossCapUsdt: 0,
                maxTradesPerDay: 6
            })
        );
    }

    function test_fork_pool_is_whsk_usdt_fee_3000() public {
        _skipUnlessFork();
        assertEq(pool.token0(), WHSK);
        assertEq(pool.token1(), USDT);
        assertEq(pool.fee(), 3000);
    }

    function test_fork_observe_600() public {
        _skipUnlessFork();
        uint32[] memory ago = new uint32[](2);
        ago[0] = 600;
        ago[1] = 0;
        (int56[] memory cum, uint160[] memory spl) = pool.observe(ago);
        assertEq(cum.length, 2);
        assertEq(spl.length, 2);
    }

    function test_fork_spot_price_sane() public {
        _skipUnlessFork();
        (uint160 sqrtP,,,,,,) = pool.slot0();
        uint256 px = vault.spotPrice1e6(sqrtP);
        assertGe(px, 0.01e6);
        assertLe(px, 1e6);
    }

    function test_fork_buy_swaps_through_router02() public {
        _skipUnlessFork();
        deal(USDT, address(vault), TWO_USDT);
        vm.startPrank(keeper);
        uint256 id = plog.commit(keccak256("fork-buy"), 7000, 900, PredictionLog.Dir.UP, 10);
        uint256 spot = vault.currentSpot1e6();
        vault.postRef(uint128(spot), uint64(block.timestamp));
        vault.buy(id, TWO_USDT);
        (bool open,, uint256 whskOut,,,,) = vault.position();
        assertTrue(open);
        assertGt(whskOut, 0);
        vault.close(1);
        vm.stopPrank();
        (open,,,,,,) = vault.position();
        assertFalse(open);
        assertGt(IERC20(USDT).balanceOf(address(vault)), 0);
    }

    function test_fork_commit_warp_resolve_SIMULATED() public {
        _skipUnlessFork();
        vm.prank(keeper);
        uint256 id = plog.commit(keccak256("fork-sim"), 5000, 900, PredictionLog.Dir.UP, 10);
        PredictionLog.Prediction memory pr = plog.getPrediction(id);
        vm.warp(uint256(pr.committedAt) + pr.horizon);
        plog.resolve(id);
        pr = plog.getPrediction(id);
        assertEq(uint8(pr.status), uint8(PredictionLog.Status.RESOLVED));
    }

    function _skipUnlessFork() internal {
        if (!vm.envOr("FORK", false)) vm.skip(true);
    }
}
