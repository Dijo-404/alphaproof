// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test, Vm} from "forge-std/Test.sol";
import {PredictionLog} from "../src/PredictionLog.sol";
import {MockPool, MockToken} from "./mocks/Mocks.sol";

contract PredictionLogTest is Test {
    uint32 constant WINDOW = 600;
    uint32 constant H = 900;
    uint16 constant P = 7000;
    uint16 constant K = 10;
    uint32 constant HIT = 9_000_000;
    uint32 constant MISS = 49_000_000;

    event PredictionResolved(uint256 indexed id, bool outcome, int24 endTick, uint32 brier1e8);
    event PredictionRevealed(uint256 indexed id, bytes32 modelHash, bytes32 featuresHash);
    event PredictionVoid(uint256 indexed id);

    MockToken internal t0;
    MockToken internal t1;
    MockPool internal pool;
    PredictionLog internal plog;
    address internal predictor = makeAddr("predictor");
    address internal stranger = makeAddr("stranger");

    function setUp() public {
        t0 = new MockToken("T0", 18);
        t1 = new MockToken("T1", 6);
        pool = new MockPool(address(t0), address(t1), 0, uint160(1 << 96));
        plog = new PredictionLog(address(pool), address(this));
        plog.setPredictor(predictor, true);
        vm.warp(block.timestamp + WINDOW);
    }

    function test_baseTick() public {
        pool.setTick(120);
        vm.warp(block.timestamp + 200);
        pool.setTick(-30);
        vm.warp(block.timestamp + 400);

        int24 twap = _twap(0);
        assertEq(twap, 20);
        assertTrue(twap != pool.tick());

        vm.prank(predictor);
        uint256 id = plog.commit(bytes32("h"), P, H, PredictionLog.Dir.UP, K);
        assertEq(plog.getPrediction(id).baseTick, twap);
    }

    function test_notPredictor() public {
        vm.expectRevert(PredictionLog.NotPredictor.selector);
        vm.prank(stranger);
        plog.commit(bytes32(0), P, H, PredictionLog.Dir.UP, K);

        vm.expectRevert(PredictionLog.NotPredictor.selector);
        vm.prank(stranger);
        plog.abstain(bytes32(0), 1);

        plog.setPredictor(predictor, false);
        vm.expectRevert(PredictionLog.NotPredictor.selector);
        vm.prank(predictor);
        plog.commit(bytes32(0), P, H, PredictionLog.Dir.UP, K);
        assertEq(plog.count(), 0);
    }

    function test_badHorizon() public {
        vm.startPrank(predictor);
        vm.expectRevert(PredictionLog.BadHorizon.selector);
        plog.commit(bytes32(0), P, 899, PredictionLog.Dir.UP, K);
        vm.expectRevert(PredictionLog.BadHorizon.selector);
        plog.commit(bytes32(0), P, 86_401, PredictionLog.Dir.UP, K);
        uint256 lo = plog.commit(bytes32(0), P, 900, PredictionLog.Dir.UP, K);
        uint256 hi = plog.commit(bytes32(uint256(1)), P, 86_400, PredictionLog.Dir.UP, K);
        vm.stopPrank();
        assertEq(plog.getPrediction(lo).horizon, 900);
        assertEq(plog.getPrediction(hi).horizon, 86_400);
    }

    function test_badProbability() public {
        vm.startPrank(predictor);
        vm.expectRevert(PredictionLog.BadProbability.selector);
        plog.commit(bytes32(0), 10_001, H, PredictionLog.Dir.UP, K);
        uint256 top = plog.commit(bytes32(0), 10_000, H, PredictionLog.Dir.UP, K);
        uint256 zero = plog.commit(bytes32(uint256(1)), 0, H, PredictionLog.Dir.UP, K);
        vm.stopPrank();
        assertEq(plog.getPrediction(top).pBps, 10_000);
        assertEq(plog.getPrediction(zero).pBps, 0);
    }

    function test_badThreshold() public {
        vm.startPrank(predictor);
        vm.expectRevert(PredictionLog.BadThreshold.selector);
        plog.commit(bytes32(0), P, H, PredictionLog.Dir.UP, 0);
        uint256 id = plog.commit(bytes32(0), P, H, PredictionLog.Dir.UP, 1);
        vm.stopPrank();
        assertEq(plog.getPrediction(id).thresholdTicks, 1);
    }

    function test_upHit() public {
        uint256 id = _commit(PredictionLog.Dir.UP, K);
        int24 endTick = int24(uint24(K + 1));
        _hold(endTick);
        vm.expectEmit(true, false, false, true);
        emit PredictionResolved(id, true, endTick, HIT);
        plog.resolve(id);
        _assertResolved(id, true, HIT, 0);
        assertEq(plog.nHits(), 1);
        assertEq(plog.sumBrier1e8(), HIT);
    }

    function test_upMiss() public {
        uint256 id = _commit(PredictionLog.Dir.UP, K);
        int24 endTick = int24(uint24(K - 1));
        _hold(endTick);
        vm.expectEmit(true, false, false, true);
        emit PredictionResolved(id, false, endTick, MISS);
        plog.resolve(id);
        _assertResolved(id, false, MISS, 0);
        assertEq(plog.nHits(), 0);
    }

    function test_downHit() public {
        uint256 id = _commit(PredictionLog.Dir.DOWN, K);
        int24 endTick = -int24(uint24(K + 1));
        _hold(endTick);
        vm.expectEmit(true, false, false, true);
        emit PredictionResolved(id, true, endTick, HIT);
        plog.resolve(id);
        _assertResolved(id, true, HIT, 0);
    }

    function test_downMiss() public {
        uint256 id = _commit(PredictionLog.Dir.DOWN, K);
        int24 endTick = -int24(uint24(K - 1));
        _hold(endTick);
        vm.expectEmit(true, false, false, true);
        emit PredictionResolved(id, false, endTick, MISS);
        plog.resolve(id);
        _assertResolved(id, false, MISS, 0);
    }

    function test_strictThreshold() public {
        uint256 up = _commit(PredictionLog.Dir.UP, K);
        _hold(int24(uint24(K)));
        plog.resolve(up);
        _assertResolved(up, false, MISS, 0);

        _flat(0);
        uint256 down = _commit(PredictionLog.Dir.DOWN, K);
        _hold(-int24(uint24(K)));
        plog.resolve(down);
        _assertResolved(down, false, MISS, 0);
    }

    function test_tooEarlyAndNotOpen() public {
        uint256 id = _commit(PredictionLog.Dir.UP, K);
        vm.warp(block.timestamp + H - 1);
        vm.expectRevert(PredictionLog.TooEarly.selector);
        plog.resolve(id);
        assertEq(uint8(plog.getPrediction(id).status), uint8(PredictionLog.Status.OPEN));

        _hold(100);
        plog.resolve(id);
        assertEq(uint8(plog.getPrediction(id).status), uint8(PredictionLog.Status.RESOLVED));

        vm.expectRevert(PredictionLog.NotOpen.selector);
        plog.resolve(id);
    }

    function test_unknownId() public {
        vm.expectRevert(PredictionLog.UnknownId.selector);
        plog.getPrediction(0);
        vm.expectRevert(PredictionLog.UnknownId.selector);
        plog.resolve(0);
        vm.expectRevert(PredictionLog.UnknownId.selector);
        plog.reveal(0, bytes32(0), bytes32(0), 0);

        _commit(PredictionLog.Dir.UP, K);
        vm.expectRevert(PredictionLog.UnknownId.selector);
        plog.getPrediction(1);
    }

    function test_scoreboard() public {
        vm.recordLogs();

        vm.prank(predictor);
        plog.abstain(keccak256("features"), 1);

        uint256 hit = _commit(PredictionLog.Dir.UP, K);
        _hold(100);
        plog.resolve(hit);

        _flat(0);
        uint256 miss = _commit(PredictionLog.Dir.UP, K);
        _hold(0);
        plog.resolve(miss);

        vm.prank(predictor);
        plog.abstain(keccak256("features-2"), 2);

        (uint256 nRes, uint256 nHits_, uint256 sumB, uint256 nAbs) = _tally();
        (
            uint256 nCommitted,
            uint256 nResolved_,
            uint256 nVoid_,
            uint256 nAbstained_,
            uint256 nHitsBoard,
            uint256 sumBoard
        ) = plog.scoreboard();

        assertEq(nCommitted, 2);
        assertEq(nCommitted, plog.count());
        assertEq(nResolved_, nRes);
        assertEq(nHitsBoard, nHits_);
        assertEq(sumBoard, sumB);
        assertEq(nAbstained_, nAbs);
        assertEq(nVoid_, 0);
        assertEq(nResolved_, 2);
        assertEq(nHitsBoard, 1);
        assertEq(sumBoard, uint256(HIT) + uint256(MISS));
        assertEq(nAbstained_, 2);
        assertEq(plog.sumBrier1e8(), sumBoard);
        assertEq(plog.nResolved(), nResolved_);
        assertEq(plog.nHits(), nHitsBoard);
        assertEq(plog.nAbstained(), nAbstained_);
    }

    function test_void() public {
        uint256 id = _commit(PredictionLog.Dir.UP, K);
        uint256 endTs = block.timestamp + H;
        vm.warp(endTs);
        pool.setOldest(endTs - WINDOW + 1);

        vm.expectEmit(true, false, false, true);
        emit PredictionVoid(id);
        plog.resolve(id);

        PredictionLog.Prediction memory p = plog.getPrediction(id);
        assertEq(uint8(p.status), uint8(PredictionLog.Status.VOID));
        assertEq(p.brier1e8, 0);
        assertFalse(p.outcome);
        assertEq(plog.nVoid(), 1);
        assertEq(plog.nResolved(), 0);
        assertEq(plog.sumBrier1e8(), 0);
        (,, uint256 nVoid_,,,) = plog.scoreboard();
        assertEq(nVoid_, 1);

        vm.expectRevert(PredictionLog.NotOpen.selector);
        plog.resolve(id);
    }

    function test_reveal() public {
        bytes32 modelHash = keccak256("model-v0");
        bytes32 featuresHash = keccak256("features");
        uint256 nonce = 42;
        bytes32 predHash = keccak256(abi.encode(modelHash, featuresHash, P, H, uint8(PredictionLog.Dir.DOWN), K, nonce));

        vm.prank(predictor);
        uint256 id = plog.commit(predHash, P, H, PredictionLog.Dir.DOWN, K);

        vm.expectRevert(PredictionLog.HashMismatch.selector);
        plog.reveal(id, modelHash, featuresHash, nonce + 1);

        vm.expectEmit(true, false, false, true);
        emit PredictionRevealed(id, modelHash, featuresHash);
        plog.reveal(id, modelHash, featuresHash, nonce);
    }

    function test_negativeTickRoundsDown() public {
        pool.setTick(-1);
        vm.warp(block.timestamp + 599);
        pool.setTick(-2);
        vm.warp(block.timestamp + 1);

        uint32[] memory ago = new uint32[](2);
        ago[0] = WINDOW;
        ago[1] = 0;
        (int56[] memory cum,) = pool.observe(ago);
        assertEq(cum[1] - cum[0], -601);
        assertEq(_twap(0), -2);

        vm.prank(predictor);
        uint256 id = plog.commit(bytes32(0), P, H, PredictionLog.Dir.DOWN, 1);
        assertEq(plog.getPrediction(id).baseTick, -2);
    }

    function test_renounceDisabled() public {
        vm.expectRevert(PredictionLog.RenounceDisabled.selector);
        plog.renounceOwnership();
        assertEq(plog.owner(), address(this));
    }

    function testFuzz_brierAtMost1e8(uint16 pBps, int24 endTick) public {
        pBps = uint16(bound(uint256(pBps), 0, 10_000));
        vm.prank(predictor);
        uint256 id = plog.commit(bytes32(uint256(pBps)), pBps, H, PredictionLog.Dir.UP, 1);
        _hold(endTick);
        plog.resolve(id);

        PredictionLog.Prediction memory p = plog.getPrediction(id);
        assertEq(uint8(p.status), uint8(PredictionLog.Status.RESOLVED));
        int256 diff = int256(uint256(p.pBps)) - (p.outcome ? int256(10_000) : int256(0));
        assertEq(p.brier1e8, uint32(uint256(diff * diff)));
        assertLe(p.brier1e8, 100_000_000);
    }

    function _commit(PredictionLog.Dir dir, uint16 k) internal returns (uint256 id) {
        bytes32 predHash = keccak256(abi.encode(dir, k, plog.count()));
        vm.prank(predictor);
        id = plog.commit(predHash, P, H, dir, k);
    }

    function _hold(int24 tick_) internal {
        pool.setTick(tick_);
        vm.warp(block.timestamp + H);
    }

    function _flat(int24 tick_) internal {
        pool.setTick(tick_);
        vm.warp(block.timestamp + WINDOW);
    }

    function _twap(uint32 endAgo) internal view returns (int24 tick) {
        uint32[] memory ago = new uint32[](2);
        ago[0] = endAgo + WINDOW;
        ago[1] = endAgo;
        (int56[] memory cum,) = pool.observe(ago);
        int56 delta = cum[1] - cum[0];
        int56 w = int56(uint56(WINDOW));
        tick = int24(delta / w);
        if (delta < 0 && delta % w != 0) tick--;
    }

    function _assertResolved(uint256 id, bool outcome, uint32 brier, int24 baseTick) internal view {
        PredictionLog.Prediction memory p = plog.getPrediction(id);
        assertEq(uint8(p.status), uint8(PredictionLog.Status.RESOLVED));
        assertEq(p.outcome, outcome);
        assertEq(p.brier1e8, brier);
        assertEq(p.baseTick, baseTick);
    }

    function _tally() internal view returns (uint256 nRes, uint256 nHits_, uint256 sumB, uint256 nAbs) {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 resT = keccak256("PredictionResolved(uint256,bool,int24,uint32)");
        bytes32 absT = keccak256("Abstained(address,bytes32,uint8,uint40)");
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics[0] == resT) {
                (bool outcome,, uint32 brier) = abi.decode(logs[i].data, (bool, int24, uint32));
                nRes++;
                if (outcome) nHits_++;
                sumB += brier;
            } else if (logs[i].topics[0] == absT) {
                nAbs++;
            }
        }
    }
}
