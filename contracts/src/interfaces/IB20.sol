// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice The subset of the B20 token precompile interface StockDuel reads.
/// @dev Canonical source: `base/base-std` -> `src/interfaces`. `multiplier()` is WAD-scaled (1e18 = 1.0)
///      and changes on corporate actions (dividends, splits) *without* emitting an event, so it must be
///      read fresh at the moment a price is needed — never cached.
interface IB20 {
    function multiplier() external view returns (uint256);
}

/// @notice B20Factory precompile (0xB20f000000000000000000000000000000000000 on Base).
interface IB20Factory {
    function isB20(address token) external view returns (bool);
}
