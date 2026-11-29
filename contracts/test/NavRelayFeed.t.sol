// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

import {Fixture} from "./utils/Fixture.sol";
import {NavRelayFeed} from "../src/feeds/NavRelayFeed.sol";
import {IndexRegistry} from "../src/IndexRegistry.sol";
import {IndexDuel} from "../src/IndexDuel.sol";
import {Allocation} from "../src/libraries/DuelTypes.sol";

contract NavRelayFeedTest is Fixture {
    address internal relayer = makeAddr("relayer");
    NavRelayFeed internal feed;
    /// Stands in for a real mainnet B20 address used as the asset id on Base Sepolia (no code there).
    address internal sndk = address(0xb200000000000000000000397293Cb8cda9a10c5);

    function setUp() public override {
        super.setUp();
        // SNDKc as published by the Coinbase API: NAV 680.40, multiplier 8.
        feed = new NavRelayFeed(owner, relayer, "SNDKc / USD NAV (relayed)", 2_500, 680.4e8, 8e18, uint64(block.timestamp - 1 hours));
    }

    // ───────────────────────────── feed ────────────────────────────────

    function test_InitialRound() public view {
        (uint80 id, int256 answer,, uint256 updatedAt,) = feed.latestRoundData();
        assertEq(id, 1);
        assertEq(answer, 680.4e8);
        assertEq(updatedAt, block.timestamp - 1 hours);
        assertEq(feed.multiplier(), 8e18);
        assertEq(feed.decimals(), 8);
    }

    function test_Post_OnlyRelayer() public {
        vm.expectRevert(abi.encodeWithSelector(NavRelayFeed.NotRelayer.selector, alice));
        vm.prank(alice);
        feed.post(690e8, 8e18, uint64(block.timestamp));
    }

    function test_Post_KeepsRoundHistory() public {
        vm.prank(relayer);
        feed.post(690e8, 8e18, uint64(block.timestamp));
        (, int256 a1,,,) = feed.getRoundData(1);
        (uint80 id, int256 a2,,,) = feed.latestRoundData();
        assertEq(a1, 680.4e8);
        assertEq(a2, 690e8);
        assertEq(id, 2);
    }

    function test_Post_RejectsNonIncreasingAndFutureTimestamps() public {
        uint64 t0 = uint64(block.timestamp - 1 hours);
        vm.startPrank(relayer);
        vm.expectRevert(abi.encodeWithSelector(NavRelayFeed.NonIncreasingTimestamp.selector, t0, t0));
        feed.post(690e8, 8e18, t0);
        vm.expectRevert(abi.encodeWithSelector(NavRelayFeed.FutureTimestamp.selector, block.timestamp + 1));
        feed.post(690e8, 8e18, uint64(block.timestamp + 1));
        vm.stopPrank();
    }

    function test_Post_RejectsBadValues() public {
        vm.startPrank(relayer);
        vm.expectRevert(abi.encodeWithSelector(NavRelayFeed.InvalidAnswer.selector, int256(0)));
        feed.post(0, 8e18, uint64(block.timestamp));
        vm.expectRevert(abi.encodeWithSelector(NavRelayFeed.InvalidMultiplier.selector, 0));
        feed.post(690e8, 0, uint64(block.timestamp));
        vm.stopPrank();
    }

    function test_Post_BoundsTokenPriceDeviation() public {
        // NAV x2 with unchanged multiplier = +100% token price -> rejected.
        vm.expectPartialRevert(NavRelayFeed.DeviationTooHigh.selector);
        vm.prank(relayer);
        feed.post(1_360.8e8, 8e18, uint64(block.timestamp));

        // ...but the owner can force a legitimate move through.
        vm.prank(owner);
        feed.forcePost(1_360.8e8, 8e18, uint64(block.timestamp));
        (, int256 answer,,,) = feed.latestRoundData();
        assertEq(answer, 1_360.8e8);
    }

    function test_Post_AllowsStockSplitInOneRound() public {
        // 2:1 split: NAV halves, multiplier doubles -> token price unchanged -> passes the bound.
        vm.prank(relayer);
        feed.post(340.2e8, 16e18, uint64(block.timestamp));
        assertEq(feed.multiplier(), 16e18);
    }

    function test_AdminSetters() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, relayer));
        vm.prank(relayer);
        feed.setRelayer(alice);

        vm.startPrank(owner);
        feed.setRelayer(alice);
        vm.expectRevert(abi.encodeWithSelector(NavRelayFeed.InvalidDeviationBound.selector, uint16(9_001)));
        feed.setMaxDeviation(9_001);
        vm.stopPrank();
        assertEq(feed.relayer(), alice);
    }

    // ───────────────────── registry + duel integration ─────────────────────

    function _listRelayed() internal {
        vm.startPrank(owner);
        registry.addAsset(sndk, "SNDKc", address(feed), 3, STALENESS);
        registry.setMultiplierSource(sndk, address(feed));
        vm.stopPrank();
    }

    function test_Registry_UsesRelayedMultiplier() public {
        _listRelayed();
        (uint256 price,) = registry.getPrice(sndk);
        assertEq(price, 5_443.2e18); // 680.40 x 8
        assertEq(registry.multiplierOf(sndk), 8e18);
    }

    function test_Registry_DefaultMultiplierSourceIsToken() public view {
        assertEq(registry.getAsset(address(aapl)).multiplierSource, address(aapl));
    }

    function test_Registry_SetMultiplierSourceOnlyOwner() public {
        _listRelayed();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        vm.prank(alice);
        registry.setMultiplierSource(sndk, alice);
    }

    function test_Duel_SplitDuringDuelIsReturnNeutral() public {
        _listRelayed();
        Allocation[] memory idx = _alloc(sndk, 5_000, address(aapl), 3_000, address(nvda), 2_000);
        vm.prank(alice);
        uint256 id = duel.createDuel(idx, STAKE, DURATION, JOIN_WINDOW);
        vm.prank(bob);
        duel.joinDuel(id, _bobIndex());

        vm.warp(block.timestamp + 1 hours);
        vm.prank(relayer);
        feed.post(340.2e8, 16e18, uint64(block.timestamp)); // 2:1 split mid-duel

        vm.warp(block.timestamp + DURATION);
        (int256 cBps,) = duel.previewReturns(id);
        assertEq(cBps, 0); // raw NAV would have shown -25% here (50% weight x -50%)
        assertEq(uint8(duel.getDuel(id).status), uint8(IndexDuel.Status.Active));
    }
}
