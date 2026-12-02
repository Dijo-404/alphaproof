// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IPool} from "./interfaces/IPool.sol";
import {Twap} from "./libraries/Twap.sol";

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

    uint32 public constant WINDOW = 600;
    uint32 public constant MIN_HORIZON = 900;
    uint32 public constant MAX_HORIZON = 86_400;

    IPool public immutable pool;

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
        pool = IPool(pool_);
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

    function abstain(bytes32 featuresHash, uint8 reason) external onlyPredictor {
        nAbstained++;
        emit Abstained(msg.sender, featuresHash, reason, uint40(block.timestamp));
    }

    function reveal(uint256 id, bytes32 modelHash, bytes32 featuresHash, uint256 nonce) external {
        Prediction storage p = _get(id);
        bytes32 h =
            keccak256(abi.encode(modelHash, featuresHash, p.pBps, p.horizon, uint8(p.dir), p.thresholdTicks, nonce));
        if (h != p.predHash) revert HashMismatch();
        emit PredictionRevealed(id, modelHash, featuresHash);
    }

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
