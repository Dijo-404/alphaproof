// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IPool} from "../interfaces/IPool.sol";

library Twap {
    function tickBetween(IPool pool, uint32 endAgo, uint32 window) internal view returns (int24) {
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
