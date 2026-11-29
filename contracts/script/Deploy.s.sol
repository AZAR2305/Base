// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {IndexRegistry} from "../src/IndexRegistry.sol";
import {IndexDuel} from "../src/IndexDuel.sol";
import {DuelRegistry} from "../src/DuelRegistry.sol";
import {MockUSDC} from "../src/mocks/MockUSDC.sol";
import {MockB20} from "../src/mocks/MockB20.sol";
import {MockV3Aggregator} from "../src/mocks/MockV3Aggregator.sol";

/// @notice Deploys IndexRegistry + IndexDuel + DuelRegistry and writes `deployments/<chainId>.json`.
///
/// Env (all optional unless noted):
///   OWNER                  admin / registry owner           (default: broadcaster)
///   FEE_RECIPIENT          platform fee receiver            (default: OWNER)
///   FEE_BPS                platform fee in bps              (default: 200 = 2%)
///   STAKE_TOKEN            USDC address. Base: 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913,
///                          Base Sepolia (Circle): 0x036CbD53842c5426634e7929541eC2318f3dCF7e.
///                          Unset + DEPLOY_MOCKS=true -> deploys a faucet MockUSDC.
///   B20_FACTORY            B20Factory precompile for isB20() checks on listing (mainnet:
///                          0xB20f000000000000000000000000000000000000). Unset = no check.
///   SEQUENCER_UPTIME_FEED  Chainlink L2 sequencer uptime feed (verify on docs.chain.link). Unset = no check.
///   DEPLOY_MOCKS           true on testnet: deploys the 10 launch tickers as MockB20 + MockV3Aggregator
///                          and lists them. Real NAVs are then mirrored in by the backend (`npm run mirror`).
///
/// Mainnet assets are NOT listed here — run `npm run seed:registry` in backend/, which pulls token +
/// feed addresses live from the Coinbase Tokenized Stocks API.
contract Deploy is Script {
    uint32 internal constant MOCK_STALENESS = 4 days;
    int256 internal constant MOCK_PLACEHOLDER_NAV = 100e8; // overwritten by the backend feed mirror

    struct MockAsset {
        string symbol;
        string name;
        uint8 tier;
    }

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address owner = vm.envOr("OWNER", deployer);
        address feeRecipient = vm.envOr("FEE_RECIPIENT", owner);
        uint16 feeBps = uint16(vm.envOr("FEE_BPS", uint256(200)));
        address stakeToken = vm.envOr("STAKE_TOKEN", address(0));
        address b20Factory = vm.envOr("B20_FACTORY", address(0));
        address sequencerFeed = vm.envOr("SEQUENCER_UPTIME_FEED", address(0));
        bool deployMocks = vm.envOr("DEPLOY_MOCKS", false);

        vm.startBroadcast(pk);

        if (stakeToken == address(0)) {
            require(deployMocks, "STAKE_TOKEN unset: pass a USDC address or DEPLOY_MOCKS=true");
            stakeToken = address(new MockUSDC());
            console2.log("MockUSDC        ", stakeToken);
        }

        // Owner is the deployer during setup so mocks can be listed in the same run; ownership is
        // handed to OWNER at the end (Ownable2Step: OWNER must call acceptOwnership()).
        IndexRegistry registry = new IndexRegistry(deployer, deployMocks ? address(0) : b20Factory, sequencerFeed);
        IndexDuel duel = new IndexDuel(deployer, IERC20(stakeToken), registry, feeRecipient, feeBps);
        DuelRegistry lens = new DuelRegistry(duel);

        string memory assetsJson = "[]";
        if (deployMocks) assetsJson = _deployMockAssets(registry, deployer);

        if (owner != deployer) {
            registry.transferOwnership(owner);
            duel.transferOwnership(owner);
        }

        vm.stopBroadcast();

        console2.log("IndexRegistry   ", address(registry));
        console2.log("IndexDuel       ", address(duel));
        console2.log("DuelRegistry    ", address(lens));

        _writeDeployment(stakeToken, registry, duel, lens, owner, deployMocks, assetsJson);
    }

    function _mockAssets() internal pure returns (MockAsset[10] memory a) {
        a[0] = MockAsset("AAPLc", "Apple Inc. (Mock B20)", 1);
        a[1] = MockAsset("MSFTc", "Microsoft Corp. (Mock B20)", 1);
        a[2] = MockAsset("NVDAc", "NVIDIA Corp. (Mock B20)", 1);
        a[3] = MockAsset("GOOGLc", "Alphabet Inc. (Mock B20)", 1);
        a[4] = MockAsset("AMZNc", "Amazon.com Inc. (Mock B20)", 1);
        a[5] = MockAsset("METAc", "Meta Platforms Inc. (Mock B20)", 1);
        a[6] = MockAsset("TSLAc", "Tesla Inc. (Mock B20)", 2);
        a[7] = MockAsset("MSTRc", "Strategy Inc. (Mock B20)", 3);
        a[8] = MockAsset("SNDKc", "Sandisk Corp. (Mock B20)", 3);
        a[9] = MockAsset("SPCXc", "SPCX (Mock B20)", 3);
    }

    function _deployMockAssets(IndexRegistry registry, address feedOwner) internal returns (string memory json) {
        MockAsset[10] memory assets = _mockAssets();
        json = "[";
        for (uint256 i; i < assets.length; ++i) {
            MockB20 token = new MockB20(feedOwner, assets[i].name, assets[i].symbol);
            MockV3Aggregator feed = new MockV3Aggregator(
                feedOwner, 8, string.concat(assets[i].symbol, " / USD NAV (mock)"), MOCK_PLACEHOLDER_NAV
            );
            registry.addAsset(address(token), assets[i].symbol, address(feed), assets[i].tier, MOCK_STALENESS);
            console2.log(assets[i].symbol, address(token), address(feed));

            json = string.concat(
                json,
                i == 0 ? "" : ",",
                '{"symbol":"',
                assets[i].symbol,
                '","token":"',
                vm.toString(address(token)),
                '","feed":"',
                vm.toString(address(feed)),
                '","tier":',
                vm.toString(assets[i].tier),
                "}"
            );
        }
        json = string.concat(json, "]");
    }

    function _writeDeployment(
        address stakeToken,
        IndexRegistry registry,
        IndexDuel duel,
        DuelRegistry lens,
        address owner,
        bool mocks,
        string memory assetsJson
    ) internal {
        string memory json = string.concat(
            "{",
            '"chainId":',
            vm.toString(block.chainid),
            ',"deployedAt":',
            vm.toString(block.timestamp),
            ',"startBlock":',
            vm.toString(block.number),
            ',"owner":"',
            vm.toString(owner),
            '","stakeToken":"',
            vm.toString(stakeToken),
            '","indexRegistry":"',
            vm.toString(address(registry)),
            '","indexDuel":"',
            vm.toString(address(duel)),
            '","duelRegistry":"',
            vm.toString(address(lens)),
            '","mocks":',
            mocks ? "true" : "false",
            ',"mockAssets":',
            assetsJson,
            "}"
        );
        string memory path = string.concat(vm.projectRoot(), "/deployments/", vm.toString(block.chainid), ".json");
        vm.writeFile(path, json);
        console2.log("Wrote", path);
    }
}
