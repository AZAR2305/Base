// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AggregatorV3Interface} from "../interfaces/AggregatorV3Interface.sol";

/// @notice Owner-updatable Chainlink V3 feed for tests and Base Sepolia, where Coinbase's
///         tokenized-stock NAV feeds don't exist. On testnet the backend's feed mirror pushes
///         real `nav_price` values from the Coinbase Tokenized Stocks API into these.
contract MockV3Aggregator is AggregatorV3Interface, Ownable {
    uint8 public immutable override decimals;
    string public override description;

    uint80 public latestRound;
    int256 public latestAnswer;
    uint256 public latestUpdatedAt;

    event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt);

    constructor(address owner_, uint8 decimals_, string memory description_, int256 initialAnswer)
        Ownable(owner_)
    {
        decimals = decimals_;
        description = description_;
        _update(initialAnswer, block.timestamp);
    }

    function updateAnswer(int256 answer) external onlyOwner {
        _update(answer, block.timestamp);
    }

    /// @notice Test helper: set an answer with an explicit timestamp (simulate stale feeds).
    function updateRoundData(int256 answer, uint256 updatedAt) external onlyOwner {
        _update(answer, updatedAt);
    }

    function latestRoundData()
        external
        view
        override
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        return (latestRound, latestAnswer, latestUpdatedAt, latestUpdatedAt, latestRound);
    }

    function _update(int256 answer, uint256 updatedAt) private {
        latestRound++;
        latestAnswer = answer;
        latestUpdatedAt = updatedAt;
        emit AnswerUpdated(answer, latestRound, updatedAt);
    }
}
