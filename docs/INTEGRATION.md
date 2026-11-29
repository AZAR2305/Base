# Frontend integration guide

Everything the frontend needs from the contracts and the backend.

- **ABIs:** `abi/*.json` (generated from the Foundry build; regenerate with `cd backend && npm run abis`).
- **Addresses:** `contracts/deployments/<chainId>.json`, or at runtime from `GET /api/config`.
- **Chain:** Base Sepolia `84532` for development, Base `8453` for mainnet.

## Units, read this first

| Thing | Unit |
| --- | --- |
| Stake | USDC, 6 decimals. `stake` fields are raw integer strings; `stakeUsdc` is the human number |
| Weights | basis points, so `10000` = 100%. An index is 3–8 distinct assets summing to exactly 10000 |
| Returns | **signed** basis points: `+250` = +2.50%, `-75` = −0.75%, `0` = flat |
| Prices (API) | USD per token as floats. `priceWad` is the exact 18-decimal integer the contract uses |
| Times | unix **seconds** onchain and in duel JSON. History points `t` and `cachedAt` are **ms** |

Token price is always **Chainlink NAV × B20 multiplier**. Use `price` and never `navPrice` for display. A
split moves NAV and the multiplier in opposite directions, so `price` stays continuous.

## Writing: the contract calls

All writes go to `IndexDuel` (`abi/IndexDuel.json`). Stakes need a USDC approval first.

```ts
// 1. approve once (or exactly `stake`)
await writeContract({ address: usdc, abi: erc20Abi, functionName: 'approve', args: [indexDuel, stake] });

// 2. BUILD + LOCK, which opens a duel
await writeContract({
  address: indexDuel, abi: indexDuelAbi, functionName: 'createDuel',
  args: [
    [{ token: AAPLc, weightBps: 4000 }, { token: TSLAc, weightBps: 3000 },
     { token: NVDAc, weightBps: 2000 }, { token: METAc, weightBps: 1000 }],
    25_000_000n,   // stake: 25 USDC
    86_400n,       // duration (s) once someone joins: 1 day
    3_600n,        // joinWindow (s): joinable for 1h, then anyone can cancel and refund the creator
  ],
});
// The duel id is in the DuelCreated event (or re-fetch GET /api/duels).

// 3. JOIN: the opponent's own index and a matching stake (approve first). The contract snapshots
//    start prices for BOTH indexes from Chainlink in this same tx.
await writeContract({ address: indexDuel, abi: indexDuelAbi, functionName: 'joinDuel', args: [duelId, opponentIndex] });

// 4. SETTLE: permissionless after endTime. The keeper does this automatically within ~20s,
//    but a "Settle now" button can call it directly from the user's wallet:
await writeContract({ address: indexDuel, abi: indexDuelAbi, functionName: 'settleDuel', args: [duelId] });

// Creator can cancel an OPEN duel any time (full refund):
await writeContract({ address: indexDuel, abi: indexDuelAbi, functionName: 'cancelDuel', args: [duelId] });
```

Limits (min stake, min and max duration, max join window) come from `GET /api/config`. Validate in the
UI before sending. Reverts use custom errors (`StakeTooLow`, `InvalidDuration`, `WeightsMustSumTo100`,
`DuplicateAsset`, `AssetInactive`, `JoinWindowClosed`, `CannotJoinOwnDuel`, `StalePrice`, …). viem decodes
them by name when you pass the ABI.

**Stake token:** real Circle USDC on both networks. On Base Sepolia, that's
`0x036CbD53842c5426634e7929541eC2318f3dCF7e`. Players get test USDC from
[faucet.circle.com](https://faucet.circle.com) (select Base Sepolia) and gas from a Base Sepolia faucet.

**Asset addresses are the real Base mainnet B20 addresses on both networks.** On Base Sepolia those
tokens don't exist, so the address is only an asset id, and prices come from `NavRelayFeed` contracts
that relay Coinbase's NAV (`source: "nav-relay"` in `/api/prices`). The frontend never transfers these
tokens, so nothing changes for it.

**Off-hours:** equity NAV feeds stop updating outside US market hours. If a feed is older than its
staleness bound (4 days), `joinDuel` and `settleDuel` revert with `StalePrice`. `GET /api/prices/snapshot`
returns `joinable: false` in that case, so you can disable the Join button.

## Reading: the REST API

Base URL: `http://localhost:3001`. Every response has `success: boolean`, and errors are `{ success: false, error }`.

### `GET /api/config`
```json
{ "chainId": 84532, "contracts": { "indexDuel": "0x…", "indexRegistry": "0x…", "duelRegistry": "0x…", "stakeToken": "0x…" },
  "duelCount": 12, "feeBps": 200, "paused": false, "explorer": "https://sepolia.basescan.org",
  "limits": { "minStakeUsdc": 1, "minDurationSec": 300, "maxDurationSec": 2592000, "maxJoinWindowSec": 604800, "settlementGracePeriodSec": 604800 } }
```

### `GET /api/assets`: the Index Builder catalog
```json
{ "assets": [ { "symbol": "AAPLc", "token": "0x…", "feed": "0x…", "feedDecimals": 8, "tier": 1, "active": true,
                "maxStaleness": 345600, "multiplierSource": "0x…", "relayed": true, "name": "Apple Inc.", "logoUrl": "https://metadata.coinbase.com/…png", "isin": "US0378331005" } ] }
```
Only offer `active: true` assets in the builder. Tier: 1 mega cap, 2 large cap, 3 high-beta/thematic.

### `GET /api/prices` (`?fresh=1` to bypass the ~8s cache)
```json
{ "prices": { "AAPLc": 358.51, "TSLAc": 398.78 },
  "assets": [ { "symbol": "AAPLc", "token": "0x…", "price": 358.51, "priceWad": "358508018025163…", "navPrice": 358.33,
                "multiplier": 1.0005, "updatedAt": 1795804516, "stale": false, "source": "nav-relay" } ],
  "blockNumber": "123", "cachedAt": 1795975001416, "anyStale": false }
```

### `GET /api/prices/snapshot`
This is the same as above, plus `joinable` (every feed is fresh enough for `joinDuel`). It is for display
only, because the contract records the real start prices itself.

### `GET /api/duels?status=open&cursor=&limit=20`
`status` is one of `open | active | settled | cancelled | refunded` and is optional. Results are newest first.
Pass `nextCursor` back as `cursor`. `null` means there are no more pages.

```json
{ "duels": [ DuelJson ], "nextCursor": 7 }
```

`DuelJson`:
```json
{ "id": 1, "status": "ACTIVE", "statusCode": 1,
  "creator": "0x…", "opponent": "0x…", "winner": null, "isDraw": false,
  "stake": "25000000", "stakeUsdc": 25, "potUsdc": 50, "feeBps": 200,
  "durationSec": 300, "createdAt": 1795975000, "joinDeadline": 1795978600, "startTime": 1795975000, "endTime": 1795975300,
  "creatorIndex":  [ { "symbol": "AAPLc", "token": "0x…", "weightBps": 5000, "startPrice": 358.51, "endPrice": null, "currentPrice": 369.26 } ],
  "opponentIndex": [ … ],
  "creatorReturnBps": null, "opponentReturnBps": null,
  "live": { "creatorReturnBps": 149, "opponentReturnBps": 0, "leader": "creator", "pricesStale": false, "asOf": 1795975011438 },
  "settleable": false }
```
- `live` is present only for ACTIVE duels. It is computed with exactly the contract's settlement math.
- `creatorReturnBps` and `opponentReturnBps` are the final values once SETTLED.
- `winner` is `null` with `isDraw: true` on an exact tie, where both stakes are refunded and no fee is taken.
- `settleable: true` means the duel is ACTIVE and past `endTime` (show a "Settle now" button).

### `GET /api/duels/:id`: one `DuelJson`
### `GET /api/duels/:id/history`: chart series for the Duel Detail page
```json
{ "duelId": 1, "status": "SETTLED", "points": [ { "t": 1795975000000, "creatorReturnBps": 0, "opponentReturnBps": 0 },
                                                 { "t": 1795975300000, "creatorReturnBps": 149, "opponentReturnBps": 0 } ] }
```
Points begin at 0/0 at join and end with the onchain final result. `stale: true` marks off-hours samples.

### `GET /api/players/:address/duels?offset=0&limit=20` returns `{ duels: DuelJson[], total }`
### `GET /api/players/:address/stats` returns `{ stats: LeaderboardEntry | null }`

### `GET /api/leaderboard?limit=50`
```json
{ "leaderboard": [ { "rank": 1, "address": "0x…", "duels": 3, "wins": 2, "losses": 1, "draws": 0, "winRate": 66.7,
                     "totalReturnBps": 412, "avgReturnBps": 137, "bestReturnBps": 300, "streak": 2, "bestWinStreak": 2,
                     "volumeUsdc": 75, "pnlUsdc": 24, "lastPlayedAt": 1795975300 } ],
  "indexedToBlock": 123 }
```
`streak` is positive for a current win streak and negative for a current losing streak. Everything is
derived from `DuelSettled` events.

### `GET /api/activity?limit=50`
This is the recent lifecycle events feed: `{ type: created|joined|settled|cancelled|refunded, duelId, actor, blockNumber, txHash }`.

### `POST /api/settle/:id`
The backend keeper settles the duel now and returns `{ txHash, duel }`. It returns `409` while prices are
stale. If `ADMIN_API_TOKEN` is set, it requires `Authorization: Bearer <token>`. Prefer calling
`settleDuel` from the user's wallet in the UI. This route is mainly for testing.

### `GET /api/health`, `GET /api/keeper`
These report liveness, the indexer cursor, and keeper and NAV relayer status.

## Getting the duel id after `createDuel`

```ts
const receipt = await waitForTransactionReceipt({ hash });
const [created] = parseEventLogs({ abi: indexDuelAbi, logs: receipt.logs, eventName: 'DuelCreated' });
const duelId = created.args.duelId;
```
