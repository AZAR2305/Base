// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

import {Fixture} from "./utils/Fixture.sol";
import {IndexRegistry} from "../src/IndexRegistry.sol";
import {Allocation} from "../src/libraries/DuelTypes.sol";
import {MockB20} from "../src/mocks/MockB20.sol";
import {MockV3Aggregator} from "../src/mocks/MockV3Aggregator.sol";

contract MockB20Factory {
    mapping(address => bool) public isB20;

    function set(address t, bool v) external {
        isB20[t] = v;
    }
}

contract IndexRegistryTest is Fixture {
    // ───────────────────────────── listing ─────────────────────────────

    function test_SeededAssets() public view {
        assertEq(registry.assetCount(), 5);
        assertEq(registry.tokenBySymbol("AAPLc"), address(aapl));
        IndexRegistry.Asset memory a = registry.getAsset(address(nvda));
        assertEq(a.symbol, "NVDAc");
        assertEq(a.feedDecimals, 8);
        assertEq(a.tier, 1);
        assertTrue(a.active && a.listed);
    }

    function test_AddAsset_RevertsForNonOwner() public {
        MockB20 t = new MockB20(owner, "X", "X");
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        vm.prank(alice);
        registry.addAsset(address(t), "MSFTc", address(feedOf[address(aapl)]), 1, STALENESS);
    }

    function test_AddAsset_RevertsOnDuplicateToken() public {
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.AssetAlreadyListed.selector, address(aapl)));
        vm.prank(owner);
        registry.addAsset(address(aapl), "AAPL2", address(feedOf[address(aapl)]), 1, STALENESS);
    }

    function test_AddAsset_RevertsOnDuplicateSymbol() public {
        MockB20 t = new MockB20(owner, "X", "X");
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.SymbolTaken.selector, "AAPLc"));
        vm.prank(owner);
        registry.addAsset(address(t), "AAPLc", address(feedOf[address(aapl)]), 1, STALENESS);
    }

    function test_AddAsset_RevertsOnBadTier() public {
        MockB20 t = new MockB20(owner, "X", "X");
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.InvalidTier.selector, uint8(4)));
        vm.prank(owner);
        registry.addAsset(address(t), "MSFTc", address(feedOf[address(aapl)]), 4, STALENESS);
    }

    function test_AddAsset_EnforcesB20FactoryWhenSet() public {
        MockB20Factory factory = new MockB20Factory();
        vm.prank(owner);
        registry.setB20Factory(address(factory));

        MockB20 t = new MockB20(owner, "MSFTc", "MSFTc");
        MockV3Aggregator f = new MockV3Aggregator(owner, 8, "MSFT", 400e8);

        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.NotB20.selector, address(t)));
        vm.prank(owner);
        registry.addAsset(address(t), "MSFTc", address(f), 1, STALENESS);

        factory.set(address(t), true);
        vm.prank(owner);
        registry.addAsset(address(t), "MSFTc", address(f), 1, STALENESS);
        assertTrue(registry.isListed(address(t)));
    }

    // ───────────────────────────── pricing ─────────────────────────────

    function test_GetPrice_NormalisesTo18Decimals() public view {
        (uint256 p, uint256 updatedAt) = registry.getPrice(address(aapl));
        assertEq(p, 230e18);
        assertEq(updatedAt, block.timestamp);
    }

    function test_GetPrice_AppliesB20Multiplier() public {
        // A 2% dividend reinvested via the multiplier: 1 token now represents 1.02 shares.
        vm.prank(owner);
        aapl.setMultiplier(1.02e18);
        (uint256 p,) = registry.getPrice(address(aapl));
        assertEq(p, 234.6e18);
    }

    function test_MultiplierOf_FallsBackForPlainErc20AndEoa() public view {
        assertEq(registry.multiplierOf(address(usdc)), 1e18);
        assertEq(registry.multiplierOf(alice), 1e18);
    }

    function test_GetPrice_RevertsWhenStale() public {
        uint256 updatedAt = block.timestamp;
        vm.warp(block.timestamp + STALENESS + 1);
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.StalePrice.selector, address(aapl), updatedAt));
        registry.getPrice(address(aapl));
    }

    function test_GetPrice_RevertsOnNonPositiveAnswer() public {
        _setPrice(aapl, 0);
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.InvalidPrice.selector, address(aapl), int256(0)));
        registry.getPrice(address(aapl));
    }

    function test_GetPrice_RevertsForUnlisted() public {
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.AssetNotListed.selector, alice));
        registry.getPrice(alice);
    }

    function test_GetPrices_Batch() public view {
        address[] memory ts = new address[](2);
        ts[0] = address(tsla);
        ts[1] = address(meta);
        (uint256[] memory ps,) = registry.getPrices(ts);
        assertEq(ps[0], 250e18);
        assertEq(ps[1], 600e18);
    }

    function test_Sequencer_DownAndGracePeriod() public {
        MockV3Aggregator seq = new MockV3Aggregator(owner, 0, "L2 Sequencer Uptime", 0);
        vm.prank(owner);
        registry.setSequencerUptimeFeed(address(seq));

        // Just came up -> still inside the grace period.
        vm.expectRevert(IndexRegistry.SequencerGracePeriodNotOver.selector);
        registry.getPrice(address(aapl));

        vm.warp(block.timestamp + 1 hours + 1);
        _refreshAllFeeds();
        registry.getPrice(address(aapl)); // ok

        vm.prank(owner);
        seq.updateAnswer(1); // 1 = sequencer down
        vm.expectRevert(IndexRegistry.SequencerDown.selector);
        registry.getPrice(address(aapl));
    }

    // ──────────────────────────── validation ───────────────────────────

    function test_ValidateIndex_Accepts() public view {
        registry.validateIndex(_aliceIndex());
    }

    function test_ValidateIndex_RejectsTooFewAssets() public {
        Allocation[] memory a = new Allocation[](2);
        a[0] = Allocation(address(aapl), 5_000);
        a[1] = Allocation(address(tsla), 5_000);
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.InvalidAssetCount.selector, 2));
        registry.validateIndex(a);
    }

    function test_ValidateIndex_RejectsBadWeightSum() public {
        Allocation[] memory a = _alloc(address(aapl), 5_000, address(tsla), 3_000, address(nvda), 1_000);
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.WeightsMustSumTo100.selector, 9_000));
        registry.validateIndex(a);
    }

    function test_ValidateIndex_RejectsDuplicate() public {
        Allocation[] memory a = _alloc(address(aapl), 5_000, address(tsla), 3_000, address(aapl), 2_000);
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.DuplicateAsset.selector, address(aapl)));
        registry.validateIndex(a);
    }

    function test_ValidateIndex_RejectsZeroWeight() public {
        Allocation[] memory a = _alloc(address(aapl), 10_000, address(tsla), 0, address(nvda), 0);
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.ZeroWeight.selector, address(tsla)));
        registry.validateIndex(a);
    }

    function test_ValidateIndex_RejectsInactive() public {
        vm.prank(owner);
        registry.setAssetActive(address(tsla), false);
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.AssetInactive.selector, address(tsla)));
        registry.validateIndex(_bobIndex());
        // ...but a deactivated asset still prices, so live duels holding it can settle.
        registry.getPrice(address(tsla));
    }
}
