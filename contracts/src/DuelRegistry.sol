// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IndexDuel} from "./IndexDuel.sol";
import {Position} from "./libraries/DuelTypes.sol";

/// @title DuelRegistry
/// @notice Read-only registry/pagination layer over {IndexDuel} for the Arena, Profile and Duel Detail
///         pages — one RPC call returns a page of fully hydrated duels (state + both indexes + prices).
/// @dev On Sui every duel was its own shared object, so a separate factory registry was needed to list
///      them. On EVM all duels already live in one contract's storage, so this contract holds no state
///      of its own: it can be redeployed or extended freely without migrating anything.
contract DuelRegistry {
    struct DuelView {
        uint256 id;
        IndexDuel.Duel duel;
        Position[] creatorPositions;
        Position[] opponentPositions;
    }

    uint256 public constant MAX_PAGE_SIZE = 50;
    /// @dev Upper bound on ids examined by a filtered scan, keeping eth_call gas predictable.
    uint256 public constant MAX_SCAN = 500;

    IndexDuel public immutable duels;

    constructor(IndexDuel duels_) {
        duels = duels_;
    }

    function totalDuels() external view returns (uint256) {
        return duels.duelCount();
    }

    function getDuel(uint256 id) public view returns (DuelView memory v) {
        v.id = id;
        v.duel = duels.getDuel(id);
        (v.creatorPositions, v.opponentPositions) = duels.getPositions(id);
    }

    /// @notice Newest-first page of all duels.
    /// @param cursor Id to start from (inclusive), walking downwards. 0 = start at the newest duel.
    /// @return page       Up to `size` duels (capped at MAX_PAGE_SIZE).
    /// @return nextCursor Pass back as `cursor` for the next page; 0 means there are no more.
    function getDuels(uint256 cursor, uint256 size)
        external
        view
        returns (DuelView[] memory page, uint256 nextCursor)
    {
        uint256 start = _start(cursor);
        size = _cap(size);
        uint256 n = start < size ? start : size;
        page = new DuelView[](n);
        for (uint256 i; i < n; ++i) {
            page[i] = getDuel(start - i);
        }
        nextCursor = start > n ? start - n : 0;
    }

    /// @notice Newest-first page of duels in one status (e.g. Open for the Arena's joinable list).
    /// @dev Scans at most MAX_SCAN ids per call; if the page isn't full, keep calling with nextCursor.
    function getDuelsByStatus(IndexDuel.Status status, uint256 cursor, uint256 size)
        external
        view
        returns (DuelView[] memory page, uint256 nextCursor)
    {
        uint256 id = _start(cursor);
        size = _cap(size);
        DuelView[] memory buf = new DuelView[](size);
        uint256 found;
        uint256 scanned;
        while (id > 0 && found < size && scanned < MAX_SCAN) {
            IndexDuel.Duel memory d = duels.getDuel(id);
            if (d.status == status) buf[found++] = getDuel(id);
            --id;
            ++scanned;
        }
        page = _truncate(buf, found);
        nextCursor = id;
    }

    /// @notice A player's duels (created or joined), newest-first.
    /// @param offset Number of the player's most recent duels to skip.
    function getPlayerDuels(address player, uint256 offset, uint256 size)
        external
        view
        returns (DuelView[] memory page, uint256 total)
    {
        uint256[] memory ids = duels.getPlayerDuelIds(player);
        total = ids.length;
        if (offset >= total) return (new DuelView[](0), total);
        size = _cap(size);
        uint256 n = total - offset < size ? total - offset : size;
        page = new DuelView[](n);
        for (uint256 i; i < n; ++i) {
            page[i] = getDuel(ids[total - 1 - offset - i]);
        }
    }

    function _start(uint256 cursor) private view returns (uint256) {
        uint256 count = duels.duelCount();
        return cursor == 0 || cursor > count ? count : cursor;
    }

    function _cap(uint256 size) private pure returns (uint256) {
        return size == 0 || size > MAX_PAGE_SIZE ? MAX_PAGE_SIZE : size;
    }

    function _truncate(DuelView[] memory buf, uint256 n) private pure returns (DuelView[] memory out) {
        out = new DuelView[](n);
        for (uint256 i; i < n; ++i) {
            out[i] = buf[i];
        }
    }
}
