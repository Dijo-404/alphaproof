// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {MockToken} from "../test/mocks/Mocks.sol";

interface IFactory {
    function createPool(address a, address b, uint24 fee) external returns (address);
    function getPool(address a, address b, uint24 fee) external view returns (address);
}

interface IPoolInit {
    function initialize(uint160 sqrtPriceX96) external;
    function increaseObservationCardinalityNext(uint16 next) external;
}

interface IPositions {
    struct MintParams {
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        uint256 deadline;
    }

    function mint(MintParams calldata p)
        external
        payable
        returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1);
}

contract Pool is Script {
    address constant FACTORY = 0x2dC2c21D1049F786C535bF9d45F999dB5474f3A0;
    address constant POSITIONS = 0x73dEc6bfa6751509b08480bd97f54b874E3b20e8;
    uint24 constant FEE = 3000;
    uint160 constant SQRT_PRICE = 22465061306951493236390;
    int24 constant MAX_TICK = 887220;
    uint256 constant WHSK_LIQ = 1_000_000e18;
    uint256 constant USDT_LIQ = 80_400e6;

    function run() external {
        require(block.chainid == 133, "testnet only");
        address me = msg.sender;
        vm.startBroadcast();
        MockToken whsk = new MockToken("tWHSK", 18);
        MockToken usdt = new MockToken("tUSDT", 6);
        while (address(usdt) < address(whsk)) usdt = new MockToken("tUSDT", 6);

        address pool = IFactory(FACTORY).createPool(address(whsk), address(usdt), FEE);
        IPoolInit(pool).initialize(SQRT_PRICE);
        IPoolInit(pool).increaseObservationCardinalityNext(240);

        whsk.mint(me, WHSK_LIQ);
        usdt.mint(me, USDT_LIQ + 1_000e6);
        whsk.approve(POSITIONS, WHSK_LIQ);
        usdt.approve(POSITIONS, USDT_LIQ);
        IPositions(POSITIONS).mint(
            IPositions.MintParams({
                token0: address(whsk),
                token1: address(usdt),
                fee: FEE,
                tickLower: -MAX_TICK,
                tickUpper: MAX_TICK,
                amount0Desired: WHSK_LIQ,
                amount1Desired: USDT_LIQ,
                amount0Min: 0,
                amount1Min: 0,
                recipient: me,
                deadline: block.timestamp + 600
            })
        );
        vm.stopBroadcast();

        console2.log("tWHSK", address(whsk));
        console2.log("tUSDT", address(usdt));
        console2.log("pool", pool);
    }
}
