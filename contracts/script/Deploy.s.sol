// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {PredictionLog} from "../src/PredictionLog.sol";
import {AgentVault} from "../src/AgentVault.sol";

contract Deploy is Script {
    address constant POOL = 0x4ff515761864e7838B0AdB8b5b2B8B7A068905dC;
    address constant ROUTER = 0x2c16f75b95Cf1390c328aB70e2CEE7f4b80bD8F3;
    address constant WHSK = 0xB210D2120d57b758EE163cFfb43e73728c471Cf1;
    address constant USDT = 0xF1B50eD67A9e2CC94Ad3c477779E2d4cBfFf9029;

    function addr(string memory name, address mainnet) internal view returns (address a) {
        a = vm.envOr(name, block.chainid == 177 ? mainnet : address(0));
        require(a != address(0), string.concat(name, " must be set on chain 133"));
    }

    function run() external {
        require(block.chainid == 177 || block.chainid == 133, "chain 177 or 133 only");
        address pool = addr("POOL_ADDRESS", POOL);
        address router = addr("ROUTER_ADDRESS", ROUTER);
        address whsk = addr("WHSK_ADDRESS", WHSK);
        address usdt = addr("USDT_ADDRESS", USDT);
        address owner = vm.envAddress("OWNER_ADDRESS");
        address keeper = vm.envAddress("KEEPER_ADDRESS");
        bool deployVault = vm.envOr("DEPLOY_VAULT", true);
        address existing = vm.envOr("EXISTING_LOG", address(0));

        vm.startBroadcast();
        PredictionLog plog;
        if (existing == address(0)) {
            plog = new PredictionLog(pool, owner);
            plog.setPredictor(keeper, true); // broadcaster must be the owner
            console2.log("PredictionLog", address(plog));
        } else {
            plog = PredictionLog(existing);
            console2.log("PredictionLog (existing)", existing);
        }

        if (deployVault) {
            AgentVault vault = new AgentVault(
                owner, keeper, address(plog), router, pool, whsk, usdt, 10e6, 100, 50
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
