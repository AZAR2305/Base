// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

import {Fixture} from "./utils/Fixture.sol";
import {IndexDuel} from "../src/IndexDuel.sol";
import {IndexRegistry} from "../src/IndexRegistry.sol";
import {DuelRegistry} from "../src/DuelRegistry.sol";
import {Allocation, Position} from "../src/libraries/DuelTypes.sol";

contract IndexDuelTest is Fixture {
    // ───────────────────────────── create ──────────────────────────────

    function test_Create_EscrowsStakeAndStoresIndex() public {
        uint256 id = _create();

        assertEq(id, 1);
        assertEq(usdc.balanceOf(address(duel)), STAKE);

        IndexDuel.Duel memory d = duel.getDuel(id);
        assertEq(d.creator, alice);
        assertEq(uint8(d.status), uint8(IndexDuel.Status.Open));
        assertEq(d.stake, STAKE);
        assertEq(d.feeBps, FEE_BPS);
        assertEq(d.joinDeadline, block.timestamp + JOIN_WINDOW);

        (Position[] memory c, Position[] memory o) = duel.getPositions(id);
        assertEq(c.length, 3);
        assertEq(o.length, 0);
        assertEq(c[0].token, address(aapl));
        assertEq(c[0].weightBps, 5_000);
        assertEq(c[0].startPrice, 0); // not snapshotted until someone joins
    }

    function test_Create_RevertsOnInvalidIndex() public {
        Allocation[] memory bad = _alloc(address(aapl), 5_000, address(tsla), 5_000, address(nvda), 5_000);
        vm.expectRevert(abi.encodeWithSelector(IndexRegistry.WeightsMustSumTo100.selector, 15_000));
        vm.prank(alice);
        duel.createDuel(bad, STAKE, DURATION, JOIN_WINDOW);
    }

    function test_Create_RevertsOnLimits() public {
        Allocation[] memory idx = _aliceIndex();
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.StakeTooLow.selector, 0.5e6, 1e6));
        duel.createDuel(idx, 0.5e6, DURATION, JOIN_WINDOW);
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.InvalidDuration.selector, uint64(30 seconds)));
        duel.createDuel(idx, STAKE, 30 seconds, JOIN_WINDOW);
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.InvalidJoinWindow.selector, uint64(0)));
        duel.createDuel(idx, STAKE, DURATION, 0);
        vm.stopPrank();
    }

    function test_Create_OneMinuteClockIsTheMinimum() public {
        assertEq(duel.minDuration(), 1 minutes);
        vm.prank(alice);
        uint256 id = duel.createDuel(_aliceIndex(), STAKE, 1 minutes, JOIN_WINDOW);
        assertEq(duel.getDuel(id).duration, 1 minutes);
    }

    // ────────────────────────────── join ───────────────────────────────

    function test_Join_SnapshotsStartPricesForBothSides() public {
        uint256 id = _create();
        // Prices move between create and join: the baseline must be the JOIN-time price.
        _setPrice(aapl, 240e8);

        vm.prank(bob);
        duel.joinDuel(id, _bobIndex());

        IndexDuel.Duel memory d = duel.getDuel(id);
        assertEq(uint8(d.status), uint8(IndexDuel.Status.Active));
        assertEq(d.opponent, bob);
        assertEq(d.startTime, block.timestamp);
        assertEq(d.endTime, block.timestamp + DURATION);
        assertEq(usdc.balanceOf(address(duel)), 2 * STAKE);

        (Position[] memory c, Position[] memory o) = duel.getPositions(id);
        assertEq(c[0].startPrice, 240e18);
        assertEq(c[1].startPrice, 140e18);
        assertEq(o[0].token, address(tsla));
        assertEq(o[0].startPrice, 250e18);
    }

    function test_Join_RevertsOnOwnDuel() public {
        uint256 id = _create();
        vm.expectRevert(IndexDuel.CannotJoinOwnDuel.selector);
        vm.prank(alice);
        duel.joinDuel(id, _bobIndex());
    }

    function test_Join_RevertsAfterJoinWindow() public {
        uint256 id = _create();
        uint64 deadline = duel.getDuel(id).joinDeadline;
        vm.warp(deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.JoinWindowClosed.selector, id, deadline));
        vm.prank(bob);
        duel.joinDuel(id, _bobIndex());
    }

    function test_Join_RevertsWhenAlreadyActive() public {
        uint256 id = _createAndJoin();
        address carol = makeAddr("carol");
        _fund(carol);
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.WrongStatus.selector, id, IndexDuel.Status.Active));
        vm.prank(carol);
        duel.joinDuel(id, _bobIndex());
    }

    function test_Join_RevertsOnStalePrice() public {
        uint256 id = _create();
        vm.warp(block.timestamp + 30 minutes);
        vm.prank(owner);
        feedOf[address(meta)].updateRoundData(600e8, block.timestamp - STALENESS - 1);
        vm.expectPartialRevert(IndexRegistry.StalePrice.selector);
        vm.prank(bob);
        duel.joinDuel(id, _bobIndex());
    }

    // ───────────────────────────── settle ──────────────────────────────

    function test_Settle_CreatorWins_PaysPotMinusFee() public {
        uint256 id = _createAndJoin();
        _setPrice(aapl, 253e8); // AAPL +10% -> Alice (50% AAPL) +5.00%, Bob flat
        vm.warp(block.timestamp + DURATION);

        uint256 aliceBefore = usdc.balanceOf(alice);

        vm.expectEmit(true, true, false, true, address(duel));
        emit IndexDuel.DuelSettled(id, alice, alice, bob, 500, 0, 196e6, 4e6, keeper);
        vm.prank(keeper); // permissionless: a third party settles
        address winner = duel.settleDuel(id);

        assertEq(winner, alice);
        assertEq(usdc.balanceOf(alice) - aliceBefore, 196e6);
        assertEq(usdc.balanceOf(treasury), 4e6);
        assertEq(usdc.balanceOf(address(duel)), 0);

        IndexDuel.Duel memory d = duel.getDuel(id);
        assertEq(uint8(d.status), uint8(IndexDuel.Status.Settled));
        assertEq(d.winner, alice);
        assertEq(d.creatorReturn, 0.05e18);
        assertEq(d.opponentReturn, 0);

        (Position[] memory c,) = duel.getPositions(id);
        assertEq(c[0].endPrice, 253e18);
    }

    function test_Settle_OpponentWins() public {
        uint256 id = _createAndJoin();
        _setPrice(tsla, 275e8); // TSLA +10% -> Bob (40% TSLA) +4.00%
        _setPrice(aapl, 227.7e8); // AAPL -1% -> Alice -0.50%
        vm.warp(block.timestamp + DURATION);

        (int256 cBps, int256 oBps) = duel.previewReturns(id);
        assertEq(cBps, -50);
        assertEq(oBps, 400);

        uint256 bobBefore = usdc.balanceOf(bob);
        duel.settleDuel(id);
        assertEq(usdc.balanceOf(bob) - bobBefore, 196e6);
        assertEq(duel.getDuel(id).winner, bob);
    }

    function test_Settle_ExactDrawRefundsBothWithoutFee() public {
        uint256 id = _createAndJoin();
        vm.warp(block.timestamp + DURATION); // nothing moved

        uint256 aliceBefore = usdc.balanceOf(alice);
        uint256 bobBefore = usdc.balanceOf(bob);
        address winner = duel.settleDuel(id);

        assertEq(winner, address(0));
        assertEq(usdc.balanceOf(alice) - aliceBefore, STAKE);
        assertEq(usdc.balanceOf(bob) - bobBefore, STAKE);
        assertEq(usdc.balanceOf(treasury), 0);
        assertEq(uint8(duel.getDuel(id).status), uint8(IndexDuel.Status.Settled));
    }

    function test_Settle_CountsCorporateActionMultiplier() public {
        uint256 id = _createAndJoin();
        // META pays a dividend reinvested through the B20 multiplier (+3%): both hold 20% META, so
        // both gain +0.60% — then GOOGL +1% gives Bob the edge (+0.40% on 40%).
        vm.prank(owner);
        meta.setMultiplier(1.03e18);
        _setPrice(googl, 181.8e8);
        vm.warp(block.timestamp + DURATION);

        (int256 cBps, int256 oBps) = duel.previewReturns(id);
        assertEq(cBps, 60);
        assertEq(oBps, 100);
        assertEq(duel.settleDuel(id), bob);
    }

    function test_Settle_RevertsBeforeEnd() public {
        uint256 id = _createAndJoin();
        uint64 endTime = duel.getDuel(id).endTime;
        vm.warp(endTime - 1);
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.NotExpired.selector, id, endTime));
        duel.settleDuel(id);
    }

    function test_Settle_RevertsTwice() public {
        uint256 id = _createAndJoin();
        vm.warp(block.timestamp + DURATION);
        duel.settleDuel(id);
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.WrongStatus.selector, id, IndexDuel.Status.Settled));
        duel.settleDuel(id);
    }

    function test_Settle_UsesFeeSnapshottedAtCreation() public {
        uint256 id = _createAndJoin();
        vm.prank(owner);
        duel.setFee(1_000, treasury); // raised to 10% mid-duel
        _setPrice(aapl, 253e8);
        vm.warp(block.timestamp + DURATION);
        duel.settleDuel(id);
        assertEq(usdc.balanceOf(treasury), 4e6); // still 2%
    }

    // ────────────────────────── cancel / refund ─────────────────────────

    function test_Cancel_ByCreatorAnytimeWhileOpen() public {
        uint256 id = _create();
        uint256 before = usdc.balanceOf(alice);
        vm.prank(alice);
        duel.cancelDuel(id);
        assertEq(usdc.balanceOf(alice) - before, STAKE);
        assertEq(uint8(duel.getDuel(id).status), uint8(IndexDuel.Status.Cancelled));
    }

    function test_Cancel_ByAnyoneOnlyAfterJoinDeadline() public {
        uint256 id = _create();
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.NotCancellable.selector, id));
        vm.prank(keeper);
        duel.cancelDuel(id);

        vm.warp(block.timestamp + JOIN_WINDOW + 1);
        uint256 before = usdc.balanceOf(alice);
        vm.prank(keeper);
        duel.cancelDuel(id);
        assertEq(usdc.balanceOf(alice) - before, STAKE); // refund always goes to the creator
    }

    function test_Cancel_RevertsWhenActive() public {
        uint256 id = _createAndJoin();
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.WrongStatus.selector, id, IndexDuel.Status.Active));
        vm.prank(alice);
        duel.cancelDuel(id);
    }

    function test_Refund_AfterGraceWhenOracleIsDown() public {
        uint256 id = _createAndJoin();
        vm.warp(block.timestamp + DURATION);

        // Oracle outage: feeds stop updating, settlement keeps reverting...
        vm.warp(block.timestamp + STALENESS + 1);
        vm.expectPartialRevert(IndexRegistry.StalePrice.selector);
        duel.settleDuel(id);

        // ...and refund isn't available until the grace period has fully elapsed.
        uint256 refundableAt = uint256(duel.getDuel(id).endTime) + duel.settlementGracePeriod();
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.GracePeriodNotOver.selector, id, refundableAt));
        duel.refundDuel(id);

        vm.warp(refundableAt + 1);
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.SettlementWindowClosed.selector, id));
        duel.settleDuel(id);

        uint256 aliceBefore = usdc.balanceOf(alice);
        uint256 bobBefore = usdc.balanceOf(bob);
        vm.prank(keeper);
        duel.refundDuel(id);
        assertEq(usdc.balanceOf(alice) - aliceBefore, STAKE);
        assertEq(usdc.balanceOf(bob) - bobBefore, STAKE);
        assertEq(uint8(duel.getDuel(id).status), uint8(IndexDuel.Status.Refunded));
    }

    // ───────────────────────────── admin ───────────────────────────────

    function test_Pause_BlocksNewDuelsButNotSettlement() public {
        uint256 id = _createAndJoin();
        vm.prank(owner);
        duel.pause();

        vm.expectRevert(Pausable.EnforcedPause.selector);
        vm.prank(alice);
        duel.createDuel(_aliceIndex(), STAKE, DURATION, JOIN_WINDOW);

        vm.warp(block.timestamp + DURATION);
        duel.settleDuel(id); // still works
    }

    function test_SetFee_CappedAt10Percent() public {
        vm.expectRevert(abi.encodeWithSelector(IndexDuel.FeeTooHigh.selector, uint16(1_001)));
        vm.prank(owner);
        duel.setFee(1_001, treasury);
    }

    // ───────────────────────────── lens ────────────────────────────────

    function test_Lens_PaginationAndFilters() public {
        for (uint256 i; i < 5; ++i) {
            _create(); // ids 1..5, all Open
        }
        vm.prank(bob);
        duel.joinDuel(2, _bobIndex()); // id 2 Active

        (DuelRegistry.DuelView[] memory page, uint256 next) = lens.getDuels(0, 2);
        assertEq(page.length, 2);
        assertEq(page[0].id, 5);
        assertEq(page[1].id, 4);
        assertEq(next, 3);

        (page, next) = lens.getDuels(next, 10);
        assertEq(page.length, 3);
        assertEq(page[2].id, 1);
        assertEq(next, 0);

        (page,) = lens.getDuelsByStatus(IndexDuel.Status.Open, 0, 10);
        assertEq(page.length, 4);

        (page,) = lens.getDuelsByStatus(IndexDuel.Status.Active, 0, 10);
        assertEq(page.length, 1);
        assertEq(page[0].id, 2);
        assertEq(page[0].opponentPositions.length, 3);

        uint256 total;
        (page, total) = lens.getPlayerDuels(bob, 0, 10);
        assertEq(total, 1);
        assertEq(page[0].id, 2);
    }

    // ───────────────────────────── fuzz ────────────────────────────────

    /// @dev Whatever the prices do, escrow is fully paid out and nobody receives more than the pot.
    function testFuzz_Settle_ConservesFunds(uint64 a, uint64 t, uint64 n, uint64 m, uint64 g) public {
        uint256 id = _createAndJoin();
        _setPrice(aapl, int256(bound(a, 1e8, 10_000e8)));
        _setPrice(tsla, int256(bound(t, 1e8, 10_000e8)));
        _setPrice(nvda, int256(bound(n, 1e8, 10_000e8)));
        _setPrice(meta, int256(bound(m, 1e8, 10_000e8)));
        _setPrice(googl, int256(bound(g, 1e8, 10_000e8)));
        vm.warp(block.timestamp + DURATION);

        uint256 aliceBefore = usdc.balanceOf(alice);
        uint256 bobBefore = usdc.balanceOf(bob);
        address winner = duel.settleDuel(id);

        uint256 paidOut = usdc.balanceOf(alice) - aliceBefore + usdc.balanceOf(bob) - bobBefore;
        assertEq(paidOut + usdc.balanceOf(treasury), 2 * STAKE);
        assertEq(usdc.balanceOf(address(duel)), 0);

        IndexDuel.Duel memory d = duel.getDuel(id);
        if (winner == alice) assertGt(d.creatorReturn, d.opponentReturn);
        else if (winner == bob) assertGt(d.opponentReturn, d.creatorReturn);
        else assertEq(d.creatorReturn, d.opponentReturn);
    }
}
