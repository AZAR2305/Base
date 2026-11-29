// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @dev 100% expressed in basis points.
uint16 constant BPS = 10_000;

/// @dev Fixed-point unit used for prices and returns (1e18 = 1.0 = +100%).
uint256 constant WAD = 1e18;

/// @notice One leg of a player's index: a whitelisted B20 token and its weight.
struct Allocation {
    address token;
    uint16 weightBps;
}

/// @notice An allocation plus the prices it was marked at.
/// @dev Prices are 18-decimal USD per token (Chainlink NAV x live B20 multiplier).
///      `startPrice` is captured when the opponent joins, `endPrice` at settlement.
struct Position {
    address token;
    uint16 weightBps;
    uint256 startPrice;
    uint256 endPrice;
}
