// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {IndexRegistry} from "../src/IndexRegistry.sol";
import {IndexDuel} from "../src/IndexDuel.sol";
import {DuelRegistry} from "../src/DuelRegistry.sol";

/// @notice Deploys IndexRegistry + IndexDuel + DuelRegistry and writes `deployments/<chainId>.json`.
///         No test doubles are deployed — assets are listed afterwards by `npm run seed:registry`
///         in backend/, which reads token + feed data live from the Coinbase Tokenized Stocks API.
///
/// Env:
///   PRIVATE_KEY            deployer (required)
///   OWNER                  admin of registry + duel contract   (default: deployer; Ownable2Step handover)
///   FEE_RECIPIENT          platform fee receiver               (default: OWNER)
///   FEE_BPS                platform fee in bps                 (default: 200 = 2%)
///   STAKE_TOKEN            USDC                                (default: Circle USDC for the chain)
///   B20_FACTORY            B20Factory precompile for isB20()   (default: the precompile on Base / Base Sepolia)
///   SEQUENCER_UPTIME_FEED  Chainlink L2 sequencer uptime feed  (default: none — set on mainnet)
contract Deploy is Script {
    address internal constant B20_FACTORY_PRECOMPILE = 0xB20f000000000000000000000000000000000000;
    address internal constant USDC_BASE = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address internal constant USDC_BASE_SEPOLIA = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address owner = vm.envOr("OWNER", deployer);
        address feeRecipient = vm.envOr("FEE_RECIPIENT", owner);
        uint16 feeBps = uint16(vm.envOr("FEE_BPS", uint256(200)));
        address stakeToken = vm.envOr("STAKE_TOKEN", _defaultUsdc());
        address b20Factory = vm.envOr("B20_FACTORY", _defaultB20Factory());
        address sequencerFeed = vm.envOr("SEQUENCER_UPTIME_FEED", address(0));

        require(stakeToken != address(0), "STAKE_TOKEN required on this chain");
        require(stakeToken.code.length > 0, "STAKE_TOKEN has no code");
        require(IERC20(stakeToken).totalSupply() > 0, "STAKE_TOKEN looks wrong (zero supply)");

        vm.startBroadcast(pk);
        IndexRegistry registry = new IndexRegistry(deployer, b20Factory, sequencerFeed);
        IndexDuel duel = new IndexDuel(deployer, IERC20(stakeToken), registry, feeRecipient, feeBps);
        DuelRegistry lens = new DuelRegistry(duel);
        if (owner != deployer) {
            // OWNER must call acceptOwnership() on both (after seeding, if the deployer seeds).
            registry.transferOwnership(owner);
            duel.transferOwnership(owner);
        }
        vm.stopBroadcast();

        console2.log("IndexRegistry ", address(registry));
        console2.log("IndexDuel     ", address(duel));
        console2.log("DuelRegistry  ", address(lens));
        console2.log("StakeToken    ", stakeToken);

        _writeDeployment(stakeToken, registry, duel, lens, owner);
    }

    function _defaultUsdc() internal view returns (address) {
        if (block.chainid == 8453) return USDC_BASE;
        if (block.chainid == 84532) return USDC_BASE_SEPOLIA;
        return address(0);
    }

    function _defaultB20Factory() internal view returns (address) {
        return block.chainid == 8453 || block.chainid == 84532 ? B20_FACTORY_PRECOMPILE : address(0);
    }

    function _writeDeployment(
        address stakeToken,
        IndexRegistry registry,
        IndexDuel duel,
        DuelRegistry lens,
        address owner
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
            '"}'
        );
        string memory path = string.concat(vm.projectRoot(), "/deployments/", vm.toString(block.chainid), ".json");
        vm.writeFile(path, json);
        console2.log("Wrote", path);
    }
}
