// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal Chainlink Data Feeds (V3) interface.
/// @dev Coinbase tokenized-stock NAV feeds are 8-decimal V3 proxies; addresses come from
///      `GET https://api.coinbase.com/v1/tokenized-stocks/nav-feeds`.
interface AggregatorV3Interface {
    function decimals() external view returns (uint8);

    function description() external view returns (string memory);

    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}
