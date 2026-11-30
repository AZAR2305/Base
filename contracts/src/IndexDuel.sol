// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {IndexRegistry} from "./IndexRegistry.sol";
import {Allocation, Position, BPS} from "./libraries/DuelTypes.sol";

/// @title IndexDuel
/// @notice Head-to-head index duels over Coinbase B20 tokenized stocks, escrowed in USDC.
///
///   BUILD/LOCK  createDuel  — creator commits a 3–8 asset weighted index + USDC stake   → OPEN
///   JOIN        joinDuel    — opponent commits their index + matching stake; start
///                             prices for BOTH indexes snapshotted onchain              → ACTIVE
///   SETTLE      settleDuel  — after endTime, ANYONE can settle: the contract reads end
///                             prices itself and pays the better weighted return        → SETTLED
///   CANCEL      cancelDuel  — creator any time while OPEN, anyone after joinDeadline   → CANCELLED
///   SAFETY      refundDuel  — if settlement is impossible (oracle outage) for the whole
///                             grace period, anyone can refund both stakes              → REFUNDED
///
/// @dev "Virtual" index design: players never custody the B20 stock tokens themselves — only USDC
///      moves. That sidesteps every funded-design B20 risk (transfer pauses, blocklists, freeze/seize,
///      multiplier-driven balance changes without Transfer events). Settlement is trust-minimised:
///      no keeper key, no submitted return values — outcomes are computed from Chainlink + the live
///      B20 multiplier inside the settle call. A backend bot just calls the public function on a timer.
contract IndexDuel is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using SafeCast for int256;

    // ───────────────────────────── Types ─────────────────────────────────

    enum Status {
        Open, //      0 — waiting for an opponent
        Active, //    1 — both indexes locked, clock running
        Settled, //   2 — paid out (winner, or both refunded on an exact draw)
        Cancelled, // 3 — no opponent joined; creator refunded
        Refunded //   4 — settlement impossible within the grace period; both refunded
    }

    struct Duel {
        // slot 0
        address creator;
        uint64 createdAt;
        Status status;
        uint16 feeBps; // fee snapshotted at creation so later admin changes can't touch it
        // slot 1
        address opponent;
        uint64 joinDeadline;
        // slot 2
        address winner; // zero until settled; stays zero on a draw
        uint64 startTime;
        // slot 3
        uint64 endTime;
        uint64 duration;
        uint128 stake; // per player, in stakeToken units
        // slot 4 — WAD-scaled weighted returns (1e18 = +100%), written at settlement
        int128 creatorReturn;
        int128 opponentReturn;
    }

    // ───────────────────────────── Constants ─────────────────────────────

    uint16 public constant MAX_FEE_BPS = 1_000; // 10% hard cap
    int256 private constant I_WAD = 1e18;
    int256 private constant I_BPS = 10_000;

    // ───────────────────────────── Immutables ────────────────────────────

    IERC20 public immutable stakeToken;
    IndexRegistry public immutable registry;

    // ───────────────────────────── Config ────────────────────────────────

    address public feeRecipient;
    uint16 public feeBps;
    uint128 public minStake;
    uint64 public minDuration;
    uint64 public maxDuration;
    uint64 public maxJoinWindow;
    uint64 public settlementGracePeriod;

    // ───────────────────────────── State ─────────────────────────────────

    uint256 public duelCount; // ids start at 1
    mapping(uint256 id => Duel) private _duels;
    mapping(uint256 id => Position[]) private _creatorPositions;
    mapping(uint256 id => Position[]) private _opponentPositions;
    mapping(address player => uint256[]) private _playerDuels;

    // ───────────────────────────── Events ────────────────────────────────

    event DuelCreated(
        uint256 indexed duelId,
        address indexed creator,
        uint256 stake,
        uint64 duration,
        uint64 joinDeadline,
        uint16 feeBps,
        Allocation[] index
    );
    event DuelJoined(
        uint256 indexed duelId,
        address indexed opponent,
        uint64 startTime,
        uint64 endTime,
        Allocation[] index,
        uint256[] creatorStartPrices,
        uint256[] opponentStartPrices
    );
    /// @param creatorReturnBps / opponentReturnBps signed weighted returns in bps (+250 = +2.50%).
    /// @param winner zero on an exact draw (both stakes refunded, no fee).
    event DuelSettled(
        uint256 indexed duelId,
        address indexed winner,
        address creator,
        address opponent,
        int256 creatorReturnBps,
        int256 opponentReturnBps,
        uint256 payout,
        uint256 fee,
        address settledBy
    );
    event DuelCancelled(uint256 indexed duelId, address indexed creator, uint256 refund, address cancelledBy);
    event DuelRefunded(uint256 indexed duelId, address creator, address opponent, uint256 refundEach);
    event FeeSet(uint16 feeBps, address feeRecipient);
    event LimitsSet(
        uint128 minStake, uint64 minDuration, uint64 maxDuration, uint64 maxJoinWindow, uint64 settlementGracePeriod
    );

    // ───────────────────────────── Errors ────────────────────────────────

    error ZeroAddress();
    error FeeTooHigh(uint16 feeBps);
    error InvalidLimits();
    error StakeTooLow(uint256 stake, uint256 minStake);
    error InvalidDuration(uint64 duration);
    error InvalidJoinWindow(uint64 joinWindow);
    error DuelNotFound(uint256 duelId);
    error WrongStatus(uint256 duelId, Status status);
    error CannotJoinOwnDuel();
    error JoinWindowClosed(uint256 duelId, uint64 joinDeadline);
    error NotExpired(uint256 duelId, uint64 endTime);
    error SettlementWindowClosed(uint256 duelId);
    error GracePeriodNotOver(uint256 duelId, uint256 refundableAt);
    error NotCancellable(uint256 duelId);

    // ──────────────────────────── Constructor ────────────────────────────

    constructor(address owner_, IERC20 stakeToken_, IndexRegistry registry_, address feeRecipient_, uint16 feeBps_)
        Ownable(owner_)
    {
        if (address(stakeToken_) == address(0) || address(registry_) == address(0)) revert ZeroAddress();
        stakeToken = stakeToken_;
        registry = registry_;
        _setFee(feeBps_, feeRecipient_);
        // Sensible defaults for a 6-decimal stablecoin; tune with setLimits().
        _setLimits({
            minStake_: 1e6, // 1 USDC
            minDuration_: 1 minutes, // short clocks for quick duels; tune with setLimits()
            maxDuration_: 30 days,
            maxJoinWindow_: 7 days,
            settlementGracePeriod_: 7 days
        });
    }

    // ───────────────────────────── Lifecycle ─────────────────────────────

    /// @notice BUILD + LOCK: open a duel with your index and stake. Requires a prior USDC approval.
    /// @param index      3–8 distinct active registry assets, weights summing to 10_000 bps.
    /// @param stake      USDC each side puts up (the pot is 2x).
    /// @param duration   seconds the duel runs once an opponent joins.
    /// @param joinWindow seconds the duel stays joinable before it can be cancelled by anyone.
    function createDuel(Allocation[] calldata index, uint128 stake, uint64 duration, uint64 joinWindow)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 duelId)
    {
        if (stake < minStake) revert StakeTooLow(stake, minStake);
        if (duration < minDuration || duration > maxDuration) revert InvalidDuration(duration);
        if (joinWindow == 0 || joinWindow > maxJoinWindow) revert InvalidJoinWindow(joinWindow);
        registry.validateIndex(index);

        duelId = ++duelCount;
        Duel storage d = _duels[duelId];
        d.creator = msg.sender;
        d.createdAt = uint64(block.timestamp);
        d.status = Status.Open;
        d.feeBps = feeBps;
        d.joinDeadline = uint64(block.timestamp) + joinWindow;
        d.duration = duration;
        d.stake = stake;

        Position[] storage positions = _creatorPositions[duelId];
        for (uint256 i; i < index.length; ++i) {
            positions.push(Position({token: index[i].token, weightBps: index[i].weightBps, startPrice: 0, endPrice: 0}));
        }
        _playerDuels[msg.sender].push(duelId);

        stakeToken.safeTransferFrom(msg.sender, address(this), stake);

        emit DuelCreated(duelId, msg.sender, stake, duration, d.joinDeadline, d.feeBps, index);
    }

    /// @notice JOIN: take the other side with your own index and a matching stake.
    ///         Start prices for both indexes are read from Chainlink in this same call, so neither
    ///         side can pick a favourable baseline.
    function joinDuel(uint256 duelId, Allocation[] calldata index) external nonReentrant whenNotPaused {
        Duel storage d = _existing(duelId);
        if (d.status != Status.Open) revert WrongStatus(duelId, d.status);
        if (msg.sender == d.creator) revert CannotJoinOwnDuel();
        if (block.timestamp > d.joinDeadline) revert JoinWindowClosed(duelId, d.joinDeadline);
        registry.validateIndex(index);

        // Snapshot creator start prices.
        Position[] storage creatorPos = _creatorPositions[duelId];
        uint256[] memory creatorStart = new uint256[](creatorPos.length);
        for (uint256 i; i < creatorPos.length; ++i) {
            (uint256 p,) = registry.getPrice(creatorPos[i].token);
            creatorPos[i].startPrice = p;
            creatorStart[i] = p;
        }

        // Record opponent index with its start prices.
        Position[] storage opponentPos = _opponentPositions[duelId];
        uint256[] memory opponentStart = new uint256[](index.length);
        for (uint256 i; i < index.length; ++i) {
            (uint256 p,) = registry.getPrice(index[i].token);
            opponentPos.push(Position({token: index[i].token, weightBps: index[i].weightBps, startPrice: p, endPrice: 0}));
            opponentStart[i] = p;
        }

        d.opponent = msg.sender;
        d.status = Status.Active;
        d.startTime = uint64(block.timestamp);
        d.endTime = uint64(block.timestamp) + d.duration;
        _playerDuels[msg.sender].push(duelId);

        stakeToken.safeTransferFrom(msg.sender, address(this), d.stake);

        emit DuelJoined(duelId, msg.sender, d.startTime, d.endTime, index, creatorStart, opponentStart);
    }

    /// @notice SETTLE + EARN: permissionless once the duel has ended. Reads end prices onchain,
    ///         computes both weighted returns, and pays the winner the pot minus the platform fee.
    ///         An exact tie refunds both players in full with no fee.
    function settleDuel(uint256 duelId) external nonReentrant returns (address winner) {
        Duel storage d = _existing(duelId);
        if (d.status != Status.Active) revert WrongStatus(duelId, d.status);
        if (block.timestamp < d.endTime) revert NotExpired(duelId, d.endTime);
        if (block.timestamp > uint256(d.endTime) + settlementGracePeriod) revert SettlementWindowClosed(duelId);

        int256 creatorReturn = _markToMarket(_creatorPositions[duelId]);
        int256 opponentReturn = _markToMarket(_opponentPositions[duelId]);

        d.creatorReturn = creatorReturn.toInt128();
        d.opponentReturn = opponentReturn.toInt128();
        d.status = Status.Settled;

        uint256 pot = uint256(d.stake) * 2;
        uint256 fee;
        uint256 payout;

        if (creatorReturn == opponentReturn) {
            // Exact draw: nobody wins, nobody pays a fee.
            payout = d.stake;
            stakeToken.safeTransfer(d.creator, d.stake);
            stakeToken.safeTransfer(d.opponent, d.stake);
        } else {
            winner = creatorReturn > opponentReturn ? d.creator : d.opponent;
            d.winner = winner;
            fee = (pot * d.feeBps) / BPS;
            payout = pot - fee;
            stakeToken.safeTransfer(winner, payout);
            if (fee != 0) stakeToken.safeTransfer(feeRecipient, fee);
        }

        emit DuelSettled(
            duelId,
            winner,
            d.creator,
            d.opponent,
            _toBps(creatorReturn),
            _toBps(opponentReturn),
            payout,
            fee,
            msg.sender
        );
    }

    /// @notice Cancel an OPEN duel and refund the creator. The creator can do this any time;
    ///         anyone can once the join window has passed (so expired duels never strand funds).
    function cancelDuel(uint256 duelId) external nonReentrant {
        Duel storage d = _existing(duelId);
        if (d.status != Status.Open) revert WrongStatus(duelId, d.status);
        if (msg.sender != d.creator && block.timestamp <= d.joinDeadline) revert NotCancellable(duelId);

        d.status = Status.Cancelled;
        stakeToken.safeTransfer(d.creator, d.stake);

        emit DuelCancelled(duelId, d.creator, d.stake, msg.sender);
    }

    /// @notice Safety valve: if an ACTIVE duel could not be settled for the whole grace period after
    ///         it ended (e.g. a prolonged oracle outage), anyone can refund both stakes in full.
    function refundDuel(uint256 duelId) external nonReentrant {
        Duel storage d = _existing(duelId);
        if (d.status != Status.Active) revert WrongStatus(duelId, d.status);
        uint256 refundableAt = uint256(d.endTime) + settlementGracePeriod;
        if (block.timestamp <= refundableAt) revert GracePeriodNotOver(duelId, refundableAt);

        d.status = Status.Refunded;
        stakeToken.safeTransfer(d.creator, d.stake);
        stakeToken.safeTransfer(d.opponent, d.stake);

        emit DuelRefunded(duelId, d.creator, d.opponent, d.stake);
    }

    // ───────────────────────────── Views ─────────────────────────────────

    function getDuel(uint256 duelId) external view returns (Duel memory) {
        return _existing(duelId);
    }

    function getPositions(uint256 duelId)
        external
        view
        returns (Position[] memory creatorPositions, Position[] memory opponentPositions)
    {
        _existing(duelId);
        return (_creatorPositions[duelId], _opponentPositions[duelId]);
    }

    function getPlayerDuelIds(address player) external view returns (uint256[] memory) {
        return _playerDuels[player];
    }

    function playerDuelCount(address player) external view returns (uint256) {
        return _playerDuels[player].length;
    }

    function getPlayerDuelIdsPage(address player, uint256 offset, uint256 size)
        external
        view
        returns (uint256[] memory ids)
    {
        uint256[] storage all = _playerDuels[player];
        if (offset >= all.length) return new uint256[](0);
        uint256 end = offset + size > all.length ? all.length : offset + size;
        ids = new uint256[](end - offset);
        for (uint256 i = offset; i < end; ++i) {
            ids[i - offset] = all[i];
        }
    }

    /// @notice Live mark-to-market of an ACTIVE duel against current prices — what the Duel Detail
    ///         chart polls. Reverts if any feed is stale (same rule settlement uses).
    /// @return creatorReturnBps / opponentReturnBps signed bps (+250 = +2.50%).
    function previewReturns(uint256 duelId) external view returns (int256 creatorReturnBps, int256 opponentReturnBps) {
        Duel storage d = _existing(duelId);
        if (d.status == Status.Settled) {
            return (_toBps(d.creatorReturn), _toBps(d.opponentReturn));
        }
        if (d.status != Status.Active) revert WrongStatus(duelId, d.status);
        creatorReturnBps = _toBps(_previewReturn(_creatorPositions[duelId]));
        opponentReturnBps = _toBps(_previewReturn(_opponentPositions[duelId]));
    }

    /// @notice True when {settleDuel} would pass its status/time checks (prices may still be stale).
    function canSettle(uint256 duelId) external view returns (bool) {
        Duel storage d = _duels[duelId];
        return d.status == Status.Active && block.timestamp >= d.endTime
            && block.timestamp <= uint256(d.endTime) + settlementGracePeriod;
    }

    // ───────────────────────────── Admin ─────────────────────────────────

    function setFee(uint16 feeBps_, address feeRecipient_) external onlyOwner {
        _setFee(feeBps_, feeRecipient_);
    }

    function setLimits(
        uint128 minStake_,
        uint64 minDuration_,
        uint64 maxDuration_,
        uint64 maxJoinWindow_,
        uint64 settlementGracePeriod_
    ) external onlyOwner {
        _setLimits(minStake_, minDuration_, maxDuration_, maxJoinWindow_, settlementGracePeriod_);
    }

    /// @notice Pauses *new* duels (create/join) only. Settlement, cancellation and refunds always
    ///         stay open so funds can never be frozen by the admin.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ───────────────────────────── Internal ──────────────────────────────

    function _existing(uint256 duelId) private view returns (Duel storage d) {
        d = _duels[duelId];
        if (d.creator == address(0)) revert DuelNotFound(duelId);
    }

    /// @dev Writes end prices into storage (auditable onchain record) and returns the weighted return.
    function _markToMarket(Position[] storage positions) private returns (int256 weighted) {
        for (uint256 i; i < positions.length; ++i) {
            Position storage p = positions[i];
            (uint256 endPrice,) = registry.getPrice(p.token);
            p.endPrice = endPrice;
            weighted += _legReturn(p.startPrice, endPrice, p.weightBps);
        }
        weighted /= I_BPS;
    }

    function _previewReturn(Position[] storage positions) private view returns (int256 weighted) {
        for (uint256 i; i < positions.length; ++i) {
            Position storage p = positions[i];
            (uint256 price,) = registry.getPrice(p.token);
            weighted += _legReturn(p.startPrice, price, p.weightBps);
        }
        weighted /= I_BPS;
    }

    /// @dev weight x (end - start) / start, WAD-scaled, still multiplied by BPS (divided once by caller).
    ///      Prices are 18-dec USD (≤ ~1e24 realistically), so the products stay far below int256 max.
    function _legReturn(uint256 startPrice, uint256 endPrice, uint16 weightBps) private pure returns (int256) {
        int256 start = SafeCast.toInt256(startPrice);
        int256 delta = SafeCast.toInt256(endPrice) - start;
        return (delta * I_WAD * int256(uint256(weightBps))) / start;
    }

    /// @dev WAD return -> signed basis points (1e18 -> 10_000).
    function _toBps(int256 wadReturn) private pure returns (int256) {
        return (wadReturn * I_BPS) / I_WAD;
    }

    function _setFee(uint16 feeBps_, address feeRecipient_) private {
        if (feeBps_ > MAX_FEE_BPS) revert FeeTooHigh(feeBps_);
        if (feeRecipient_ == address(0)) revert ZeroAddress();
        feeBps = feeBps_;
        feeRecipient = feeRecipient_;
        emit FeeSet(feeBps_, feeRecipient_);
    }

    function _setLimits(
        uint128 minStake_,
        uint64 minDuration_,
        uint64 maxDuration_,
        uint64 maxJoinWindow_,
        uint64 settlementGracePeriod_
    ) private {
        if (
            minStake_ == 0 || minDuration_ == 0 || minDuration_ > maxDuration_ || maxJoinWindow_ == 0
                || settlementGracePeriod_ < 1 hours
        ) revert InvalidLimits();
        minStake = minStake_;
        minDuration = minDuration_;
        maxDuration = maxDuration_;
        maxJoinWindow = maxJoinWindow_;
        settlementGracePeriod = settlementGracePeriod_;
        emit LimitsSet(minStake_, minDuration_, maxDuration_, maxJoinWindow_, settlementGracePeriod_);
    }
}
