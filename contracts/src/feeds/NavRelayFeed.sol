// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

import {AggregatorV3Interface} from "../interfaces/AggregatorV3Interface.sol";

/// @title NavRelayFeed
/// @notice Chainlink-V3-compatible push feed that relays a Coinbase tokenized stock's NAV and its B20
///         multiplier onto a chain where Coinbase's native NAV feeds don't exist (Base Sepolia).
///
///         On Base mainnet the registry points straight at Coinbase's Chainlink NAV feeds and reads the
///         multiplier from the B20 token itself — this contract is not used there. On testnet, an
///         authorised relayer posts the values published by the Coinbase Tokenized Stocks API
///         (`nav_price`, `multiplier`, `nav_price_updated_at`), which are themselves sourced from those
///         mainnet Chainlink feeds.
///
/// @dev Trust model: the relayer is trusted to post honest values. The contract bounds the damage of a
///      faulty or compromised relayer: answers must be positive, timestamps strictly increasing and never
///      in the future, and the *token price* (NAV x multiplier) may move at most `maxDeviationBps` per
///      round. Bounding token price rather than NAV lets stock splits — NAV ÷ n, multiplier × n — pass in
///      a single update. The owner can rotate the relayer, retune the bound, or force a round through.
contract NavRelayFeed is AggregatorV3Interface, Ownable2Step {
    uint8 public constant override decimals = 8;
    uint256 public constant WAD = 1e18;
    uint16 public constant MAX_DEVIATION_CAP_BPS = 9_000;

    struct Round {
        int192 answer; // NAV, 8 decimals
        uint64 updatedAt; // source timestamp (Chainlink update time on mainnet)
        uint256 multiplier; // B20 multiplier, WAD
        uint64 postedAt; // block time the round was relayed
    }

    string public override description;
    address public relayer;
    /// @notice Max token-price move per round, in bps (e.g. 2_500 = 25%).
    uint16 public maxDeviationBps;

    uint80 public latestRound;
    mapping(uint80 roundId => Round) private _rounds;

    event RoundPosted(uint80 indexed roundId, int256 answer, uint256 multiplier, uint256 updatedAt);
    event RelayerSet(address indexed relayer);
    event MaxDeviationSet(uint16 maxDeviationBps);

    error NotRelayer(address caller);
    error ZeroAddress();
    error InvalidAnswer(int256 answer);
    error InvalidMultiplier(uint256 multiplier);
    error NonIncreasingTimestamp(uint256 updatedAt, uint256 latestUpdatedAt);
    error FutureTimestamp(uint256 updatedAt);
    error DeviationTooHigh(uint256 deviationBps, uint256 maxDeviationBps);
    error InvalidDeviationBound(uint16 bps);
    error NoDataPresent();

    modifier onlyRelayer() {
        if (msg.sender != relayer) revert NotRelayer(msg.sender);
        _;
    }

    constructor(
        address owner_,
        address relayer_,
        string memory description_,
        uint16 maxDeviationBps_,
        int256 initialAnswer,
        uint256 initialMultiplier,
        uint64 initialUpdatedAt
    ) Ownable(owner_) {
        description = description_;
        _setRelayer(relayer_);
        _setMaxDeviation(maxDeviationBps_);
        _post(initialAnswer, initialMultiplier, initialUpdatedAt, false);
    }

    // ───────────────────────────── relaying ─────────────────────────────

    /// @notice Relay a new NAV / multiplier observation.
    function post(int256 answer, uint256 multiplierWad, uint64 updatedAt) external onlyRelayer {
        _post(answer, multiplierWad, updatedAt, true);
    }

    /// @notice Owner escape hatch for a legitimate move beyond the deviation bound.
    function forcePost(int256 answer, uint256 multiplierWad, uint64 updatedAt) external onlyOwner {
        _post(answer, multiplierWad, updatedAt, false);
    }

    function setRelayer(address relayer_) external onlyOwner {
        _setRelayer(relayer_);
    }

    function setMaxDeviation(uint16 bps) external onlyOwner {
        _setMaxDeviation(bps);
    }

    // ─────────────────────────── Chainlink V3 ───────────────────────────

    function latestRoundData()
        external
        view
        override
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        return getRoundData(latestRound);
    }

    function getRoundData(uint80 roundId)
        public
        view
        returns (uint80, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        Round storage r = _rounds[roundId];
        if (r.updatedAt == 0) revert NoDataPresent();
        return (roundId, r.answer, r.updatedAt, r.updatedAt, roundId);
    }

    /// @notice Latest relayed B20 multiplier (WAD) — IndexRegistry reads this as the asset's
    ///         multiplier source on chains without the real B20 token.
    function multiplier() external view returns (uint256) {
        return _rounds[latestRound].multiplier;
    }

    function getRound(uint80 roundId) external view returns (Round memory) {
        return _rounds[roundId];
    }

    // ───────────────────────────── internal ─────────────────────────────

    function _post(int256 answer, uint256 multiplierWad, uint64 updatedAt, bool checkDeviation) private {
        if (answer <= 0 || answer > type(int192).max) revert InvalidAnswer(answer);
        if (multiplierWad == 0) revert InvalidMultiplier(multiplierWad);
        if (updatedAt > block.timestamp) revert FutureTimestamp(updatedAt);

        uint80 prevId = latestRound;
        if (prevId != 0) {
            Round storage prev = _rounds[prevId];
            if (updatedAt <= prev.updatedAt) revert NonIncreasingTimestamp(updatedAt, prev.updatedAt);
            if (checkDeviation) {
                // forge-lint: disable-next-line(unsafe-typecast) -- both answers are > 0
                uint256 oldPrice = uint256(int256(prev.answer)) * prev.multiplier;
                // forge-lint: disable-next-line(unsafe-typecast) -- answer > 0 checked above
                uint256 newPrice = uint256(answer) * multiplierWad;
                uint256 diff = newPrice > oldPrice ? newPrice - oldPrice : oldPrice - newPrice;
                uint256 devBps = (diff * 10_000) / oldPrice;
                if (devBps > maxDeviationBps) revert DeviationTooHigh(devBps, maxDeviationBps);
            }
        } else if (updatedAt == 0) {
            revert NonIncreasingTimestamp(updatedAt, 0);
        }

        uint80 id = prevId + 1;
        // forge-lint: disable-next-line(unsafe-typecast) -- bounded by int192.max above
        _rounds[id] = Round({
            answer: int192(answer),
            updatedAt: updatedAt,
            multiplier: multiplierWad,
            postedAt: uint64(block.timestamp)
        });
        latestRound = id;
        emit RoundPosted(id, answer, multiplierWad, updatedAt);
    }

    function _setRelayer(address relayer_) private {
        if (relayer_ == address(0)) revert ZeroAddress();
        relayer = relayer_;
        emit RelayerSet(relayer_);
    }

    function _setMaxDeviation(uint16 bps) private {
        if (bps == 0 || bps > MAX_DEVIATION_CAP_BPS) revert InvalidDeviationBound(bps);
        maxDeviationBps = bps;
        emit MaxDeviationSet(bps);
    }
}
