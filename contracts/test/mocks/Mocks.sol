// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IRouter} from "../../src/interfaces/IRouter.sol";

contract MockToken is ERC20 {
    uint8 private immutable _dec;

    constructor(string memory n, uint8 d) ERC20(n, n) {
        _dec = d;
    }

    function decimals() public view override returns (uint8) {
        return _dec;
    }

    function mint(address to, uint256 amt) external {
        _mint(to, amt);
    }
}

contract MockPool {
    struct Seg {
        uint256 start;
        int24 tick;
    }

    address public token0;
    address public token1;
    uint24 public fee = 3000;
    uint160 public sqrtPriceX96;
    Seg[] public segs;
    uint256 public oldest;

    constructor(address t0, address t1, int24 tick_, uint160 sqrtP) {
        token0 = t0;
        token1 = t1;
        sqrtPriceX96 = sqrtP;
        segs.push(Seg(block.timestamp, tick_));
    }

    function setTick(int24 tick_) external {
        segs.push(Seg(block.timestamp, tick_));
    }

    function setOldest(uint256 ts) external {
        oldest = ts;
    }

    function setSqrtPrice(uint160 sqrtP) external {
        sqrtPriceX96 = sqrtP;
    }

    function tick() public view returns (int24) {
        return segs[segs.length - 1].tick;
    }

    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool) {
        return (sqrtPriceX96, tick(), 0, 240, 240, 0, true);
    }

    function cumAt(uint256 t) public view returns (int56) {
        require(t >= segs[0].start && t >= oldest, "OLD");
        int256 c;
        for (uint256 i; i < segs.length && segs[i].start <= t; i++) {
            uint256 end = i + 1 < segs.length && segs[i + 1].start < t ? segs[i + 1].start : t;
            c += int256(segs[i].tick) * int256(end - segs[i].start);
        }
        return int56(c);
    }

    function observe(uint32[] calldata agos) external view returns (int56[] memory cum, uint160[] memory spl) {
        cum = new int56[](agos.length);
        spl = new uint160[](agos.length);
        for (uint256 i; i < agos.length; i++) {
            cum[i] = cumAt(block.timestamp - agos[i]);
        }
    }
}

contract MockRouter is IRouter {
    address public usdt;
    uint256 public price1e6;
    uint256 public impactBps;
    MockPool public pool;
    int24 public tickMove;

    constructor(address usdt_, uint256 price1e6_) {
        usdt = usdt_;
        price1e6 = price1e6_;
    }

    function setPrice(uint256 p) external {
        price1e6 = p;
    }

    function setImpact(uint256 bps) external {
        impactBps = bps;
    }

    function setTickMove(MockPool p, int24 move) external {
        pool = p;
        tickMove = move;
    }

    function exactInputSingle(ExactInputSingleParams calldata p) external payable returns (uint256 out) {
        out = p.tokenIn == usdt ? p.amountIn * 1e18 / price1e6 : p.amountIn * price1e6 / 1e18;
        out = out * (10_000 - impactBps) / 10_000;
        require(out >= p.amountOutMinimum, "Too little received");
        MockToken(p.tokenIn).transferFrom(msg.sender, address(this), p.amountIn);
        MockToken(p.tokenOut).mint(p.recipient, out);
        if (address(pool) != address(0)) pool.setTick(pool.tick() + tickMove);
    }
}
