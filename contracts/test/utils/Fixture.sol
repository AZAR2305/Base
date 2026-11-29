// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";

import {IndexRegistry} from "../../src/IndexRegistry.sol";
import {IndexDuel} from "../../src/IndexDuel.sol";
import {DuelRegistry} from "../../src/DuelRegistry.sol";
import {Allocation} from "../../src/libraries/DuelTypes.sol";
import {MockUSDC} from "../../src/mocks/MockUSDC.sol";
import {MockB20} from "../../src/mocks/MockB20.sol";
import {MockV3Aggregator} from "../../src/mocks/MockV3Aggregator.sol";

/// @dev Five mock tokenized stocks with 8-decimal NAV feeds, a registry, a duel contract and a lens.
abstract contract Fixture is Test {
    uint32 internal constant STALENESS = 4 days; // covers a full weekend + Monday-holiday gap
    uint128 internal constant STAKE = 100e6; // 100 USDC
    uint64 internal constant DURATION = 1 days;
    uint64 internal constant JOIN_WINDOW = 1 hours;
    uint16 internal constant FEE_BPS = 200; // 2%

    address internal owner = makeAddr("owner");
    address internal treasury = makeAddr("treasury");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal keeper = makeAddr("keeper");

    MockUSDC internal usdc;
    IndexRegistry internal registry;
    IndexDuel internal duel;
    DuelRegistry internal lens;

    MockB20 internal aapl;
    MockB20 internal tsla;
    MockB20 internal nvda;
    MockB20 internal meta;
    MockB20 internal googl;

    mapping(address token => MockV3Aggregator) internal feedOf;

    function setUp() public virtual {
        vm.warp(1_767_225_600); // 2026-01-01, so timestamp arithmetic never underflows

        usdc = new MockUSDC();
        registry = new IndexRegistry(owner, address(0), address(0));
        duel = new IndexDuel(owner, usdc, registry, treasury, FEE_BPS);
        lens = new DuelRegistry(duel);

        aapl = _list("AAPLc", 1, 230e8);
        tsla = _list("TSLAc", 3, 250e8);
        nvda = _list("NVDAc", 1, 140e8);
        meta = _list("METAc", 2, 600e8);
        googl = _list("GOOGLc", 2, 180e8);

        _fund(alice);
        _fund(bob);
    }

    // ───────────────────────────── helpers ─────────────────────────────

    function _list(string memory symbol, uint8 tier, int256 navE8) internal returns (MockB20 token) {
        token = new MockB20(owner, symbol, symbol);
        MockV3Aggregator feed = new MockV3Aggregator(owner, 8, string.concat(symbol, " / USD NAV"), navE8);
        feedOf[address(token)] = feed;
        vm.prank(owner);
        registry.addAsset(address(token), symbol, address(feed), tier, STALENESS);
    }

    function _fund(address who) internal {
        usdc.mint(who, 10_000e6);
        vm.prank(who);
        usdc.approve(address(duel), type(uint256).max);
    }

    function _setPrice(MockB20 token, int256 navE8) internal {
        vm.prank(owner);
        feedOf[address(token)].updateAnswer(navE8);
    }

    function _alloc(address t0, uint16 w0, address t1, uint16 w1, address t2, uint16 w2)
        internal
        pure
        returns (Allocation[] memory a)
    {
        a = new Allocation[](3);
        a[0] = Allocation(t0, w0);
        a[1] = Allocation(t1, w1);
        a[2] = Allocation(t2, w2);
    }

    /// @dev Alice: 50% AAPL / 30% NVDA / 20% META
    function _aliceIndex() internal view returns (Allocation[] memory) {
        return _alloc(address(aapl), 5_000, address(nvda), 3_000, address(meta), 2_000);
    }

    /// @dev Bob: 40% TSLA / 40% GOOGL / 20% META
    function _bobIndex() internal view returns (Allocation[] memory) {
        return _alloc(address(tsla), 4_000, address(googl), 4_000, address(meta), 2_000);
    }

    function _create() internal returns (uint256 id) {
        vm.prank(alice);
        id = duel.createDuel(_aliceIndex(), STAKE, DURATION, JOIN_WINDOW);
    }

    function _createAndJoin() internal returns (uint256 id) {
        id = _create();
        vm.prank(bob);
        duel.joinDuel(id, _bobIndex());
    }

    /// @dev Move every feed's timestamp forward with the clock so prices stay fresh.
    function _refreshAllFeeds() internal {
        MockB20[5] memory all = [aapl, tsla, nvda, meta, googl];
        vm.startPrank(owner);
        for (uint256 i; i < all.length; ++i) {
            MockV3Aggregator f = feedOf[address(all[i])];
            f.updateAnswer(f.latestAnswer());
        }
        vm.stopPrank();
    }
}
