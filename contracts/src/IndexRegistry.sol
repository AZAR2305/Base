// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

import {AggregatorV3Interface} from "./interfaces/AggregatorV3Interface.sol";
import {IB20, IB20Factory} from "./interfaces/IB20.sol";
import {Allocation, BPS, WAD} from "./libraries/DuelTypes.sol";

/// @title IndexRegistry
/// @notice Whitelist of tradeable Coinbase B20 tokenized stocks, each mapped to its Chainlink NAV feed.
///         Also the single price source for StockDuel: every price is read live, onchain, as
///
///             tokenPrice = navPrice (Chainlink) x multiplier() (B20 precompile, WAD)
///
///         which matches Base's documented formula for tokenized-stock pricing. Because the multiplier
///         moves on corporate actions with no event, it is read fresh on every call.
/// @dev Reusable market infrastructure: any Base app can settle against `getPrice(token)`.
contract IndexRegistry is Ownable2Step {
    // ───────────────────────────── Constants ─────────────────────────────

    uint256 public constant MIN_ASSETS = 3;
    uint256 public constant MAX_ASSETS = 8;
    uint8 public constant MIN_TIER = 1;
    uint8 public constant MAX_TIER = 3;
    /// @notice Chainlink's recommended wait after the L2 sequencer comes back up.
    uint256 public constant SEQUENCER_GRACE_PERIOD = 1 hours;

    // ───────────────────────────── Storage ───────────────────────────────

    struct Asset {
        AggregatorV3Interface feed;
        uint32 maxStaleness; // seconds a feed answer stays usable
        uint8 feedDecimals;
        uint8 tier; // 1 = mega cap, 2 = large cap, 3 = high-beta / thematic
        bool active; // usable in *new* indexes; delisted assets still price for open duels
        bool listed;
        string symbol;
        /// @dev Contract whose multiplier() (WAD) scales the NAV. The B20 token itself on Base mainnet;
        ///      the NavRelayFeed on chains where the real B20 isn't deployed (Base Sepolia).
        address multiplierSource;
    }

    /// @notice Optional B20Factory precompile used to verify a token is a genuine B20 before listing.
    ///         Zero disables the check (e.g. local test chains without the precompile).
    IB20Factory public b20Factory;

    /// @notice Optional Chainlink L2 sequencer uptime feed. Zero disables the check.
    AggregatorV3Interface public sequencerUptimeFeed;

    address[] private _tokens;
    mapping(address token => Asset) private _assets;
    mapping(bytes32 symbolHash => address token) private _tokenBySymbol;

    // ───────────────────────────── Events ────────────────────────────────

    event AssetAdded(address indexed token, string symbol, address feed, uint8 tier, uint32 maxStaleness);
    event AssetUpdated(address indexed token, address feed, uint8 tier, uint32 maxStaleness);
    event AssetActiveSet(address indexed token, bool active);
    event MultiplierSourceSet(address indexed token, address source);
    event B20FactorySet(address factory);
    event SequencerUptimeFeedSet(address feed);

    // ───────────────────────────── Errors ────────────────────────────────

    error ZeroAddress();
    error AssetAlreadyListed(address token);
    error AssetNotListed(address token);
    error AssetInactive(address token);
    error SymbolTaken(string symbol);
    error EmptySymbol();
    error InvalidTier(uint8 tier);
    error InvalidStaleness();
    error UnsupportedFeedDecimals(uint8 decimals);
    error NotB20(address token);
    error InvalidPrice(address token, int256 answer);
    error StalePrice(address token, uint256 updatedAt);
    error SequencerDown();
    error SequencerGracePeriodNotOver();
    error InvalidAssetCount(uint256 count);
    error ZeroWeight(address token);
    error DuplicateAsset(address token);
    error WeightsMustSumTo100(uint256 totalBps);

    // ──────────────────────────── Constructor ────────────────────────────

    constructor(address owner_, address b20Factory_, address sequencerUptimeFeed_) Ownable(owner_) {
        b20Factory = IB20Factory(b20Factory_);
        sequencerUptimeFeed = AggregatorV3Interface(sequencerUptimeFeed_);
        emit B20FactorySet(b20Factory_);
        emit SequencerUptimeFeedSet(sequencerUptimeFeed_);
    }

    // ─────────────────────────── Admin: assets ───────────────────────────

    /// @notice Whitelist a B20 token and bind it to its Chainlink NAV feed.
    function addAsset(address token, string calldata symbol, address feed, uint8 tier, uint32 maxStaleness)
        external
        onlyOwner
    {
        if (token == address(0) || feed == address(0)) revert ZeroAddress();
        if (_assets[token].listed) revert AssetAlreadyListed(token);
        if (bytes(symbol).length == 0) revert EmptySymbol();
        bytes32 symbolHash = keccak256(bytes(symbol));
        if (_tokenBySymbol[symbolHash] != address(0)) revert SymbolTaken(symbol);
        _checkTier(tier);
        if (maxStaleness == 0) revert InvalidStaleness();
        if (address(b20Factory) != address(0) && !b20Factory.isB20(token)) revert NotB20(token);

        uint8 dec = _feedDecimals(feed);

        _assets[token] = Asset({
            feed: AggregatorV3Interface(feed),
            maxStaleness: maxStaleness,
            feedDecimals: dec,
            tier: tier,
            active: true,
            listed: true,
            symbol: symbol,
            multiplierSource: token
        });
        _tokenBySymbol[symbolHash] = token;
        _tokens.push(token);

        emit AssetAdded(token, symbol, feed, tier, maxStaleness);
    }

    /// @notice Repoint an asset's feed / tier / staleness bound (e.g. Chainlink proxy migration).
    function updateAsset(address token, address feed, uint8 tier, uint32 maxStaleness) external onlyOwner {
        Asset storage a = _listed(token);
        if (feed == address(0)) revert ZeroAddress();
        _checkTier(tier);
        if (maxStaleness == 0) revert InvalidStaleness();

        a.feed = AggregatorV3Interface(feed);
        a.feedDecimals = _feedDecimals(feed);
        a.tier = tier;
        a.maxStaleness = maxStaleness;

        emit AssetUpdated(token, feed, tier, maxStaleness);
    }

    /// @notice Enable / disable an asset for *new* indexes. Existing duels keep pricing it.
    function setAssetActive(address token, bool active) external onlyOwner {
        _listed(token).active = active;
        emit AssetActiveSet(token, active);
    }

    /// @notice Point an asset's multiplier at another contract exposing `multiplier()` (WAD).
    ///         Used on testnets where a NavRelayFeed relays the real token's multiplier.
    function setMultiplierSource(address token, address source) external onlyOwner {
        if (source == address(0)) revert ZeroAddress();
        _listed(token).multiplierSource = source;
        emit MultiplierSourceSet(token, source);
    }

    function setB20Factory(address factory) external onlyOwner {
        b20Factory = IB20Factory(factory);
        emit B20FactorySet(factory);
    }

    function setSequencerUptimeFeed(address feed) external onlyOwner {
        sequencerUptimeFeed = AggregatorV3Interface(feed);
        emit SequencerUptimeFeedSet(feed);
    }

    // ───────────────────────────── Pricing ───────────────────────────────

    /// @notice Live token price in 18-decimal USD: Chainlink NAV x B20 multiplier.
    /// @return price 18-decimal USD price of one token.
    /// @return updatedAt Timestamp of the underlying Chainlink answer.
    function getPrice(address token) public view returns (uint256 price, uint256 updatedAt) {
        Asset storage a = _listed(token);
        _checkSequencer();

        int256 answer;
        (, answer,, updatedAt,) = a.feed.latestRoundData();
        if (answer <= 0) revert InvalidPrice(token, answer);
        if (updatedAt == 0 || updatedAt > block.timestamp || block.timestamp - updatedAt > a.maxStaleness) {
            revert StalePrice(token, updatedAt);
        }

        // forge-lint: disable-next-line(unsafe-typecast) -- answer > 0 checked above
        uint256 nav = uint256(answer) * 10 ** (18 - a.feedDecimals);
        price = (nav * multiplierOf(token)) / WAD;
    }

    /// @notice Batch version of {getPrice}.
    function getPrices(address[] calldata tokens)
        external
        view
        returns (uint256[] memory prices, uint256[] memory updatedAts)
    {
        uint256 n = tokens.length;
        prices = new uint256[](n);
        updatedAts = new uint256[](n);
        for (uint256 i; i < n; ++i) {
            (prices[i], updatedAts[i]) = getPrice(tokens[i]);
        }
    }

    /// @notice Current B20 multiplier (WAD), read live from the asset's multiplier source (the B20
    ///         token on mainnet). Falls back to 1.0 if the source doesn't answer.
    /// @dev Low-level staticcall so a code-less or non-B20 address can't revert pricing.
    function multiplierOf(address token) public view returns (uint256) {
        address source = _assets[token].listed ? _assets[token].multiplierSource : token;
        (bool ok, bytes memory data) = source.staticcall(abi.encodeCall(IB20.multiplier, ()));
        if (!ok || data.length < 32) return WAD;
        uint256 m = abi.decode(data, (uint256));
        return m == 0 ? WAD : m;
    }

    // ──────────────────────────── Validation ─────────────────────────────

    /// @notice Reverts unless `index` is a valid duel basket: 3–8 distinct active assets,
    ///         every weight > 0, weights summing to exactly 100%.
    function validateIndex(Allocation[] calldata index) external view {
        uint256 n = index.length;
        if (n < MIN_ASSETS || n > MAX_ASSETS) revert InvalidAssetCount(n);

        uint256 total;
        for (uint256 i; i < n; ++i) {
            address token = index[i].token;
            Asset storage a = _assets[token];
            if (!a.listed) revert AssetNotListed(token);
            if (!a.active) revert AssetInactive(token);
            if (index[i].weightBps == 0) revert ZeroWeight(token);
            for (uint256 j; j < i; ++j) {
                if (index[j].token == token) revert DuplicateAsset(token);
            }
            total += index[i].weightBps;
        }
        if (total != BPS) revert WeightsMustSumTo100(total);
    }

    // ─────────────────────────────── Views ───────────────────────────────

    function assetCount() external view returns (uint256) {
        return _tokens.length;
    }

    function getAssetTokens() external view returns (address[] memory) {
        return _tokens;
    }

    function getAsset(address token) external view returns (Asset memory) {
        return _listed(token);
    }

    function tokenBySymbol(string calldata symbol) external view returns (address) {
        return _tokenBySymbol[keccak256(bytes(symbol))];
    }

    function isListed(address token) external view returns (bool) {
        return _assets[token].listed;
    }

    function isActive(address token) external view returns (bool) {
        return _assets[token].active;
    }

    // ───────────────────────────── Internal ──────────────────────────────

    function _listed(address token) private view returns (Asset storage a) {
        a = _assets[token];
        if (!a.listed) revert AssetNotListed(token);
    }

    function _checkTier(uint8 tier) private pure {
        if (tier < MIN_TIER || tier > MAX_TIER) revert InvalidTier(tier);
    }

    function _feedDecimals(address feed) private view returns (uint8 dec) {
        dec = AggregatorV3Interface(feed).decimals();
        if (dec > 18) revert UnsupportedFeedDecimals(dec);
    }

    /// @dev Chainlink's L2 guidance: reject prices while the sequencer is down and for a grace
    ///      period after it restarts, so nobody can settle against a feed that couldn't update.
    function _checkSequencer() private view {
        AggregatorV3Interface feed = sequencerUptimeFeed;
        if (address(feed) == address(0)) return;
        (, int256 answer, uint256 startedAt,,) = feed.latestRoundData();
        if (answer != 0) revert SequencerDown();
        if (block.timestamp - startedAt <= SEQUENCER_GRACE_PERIOD) revert SequencerGracePeriodNotOver();
    }
}
