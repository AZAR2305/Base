# StockDuel (working name)

Head-to-head index duels over **Coinbase tokenized equities (B20)** on Base.

Two players each build a weighted basket of real tokenized stocks (AAPLc, TSLAc, NVDAc, …), lock it
with a USDC stake, and the basket with the better weighted return over the duel window wins the pot.
Settlement is computed **fully onchain** from Chainlink NAV feeds × the live B20 `multiplier()`.

Built for the Base **Stocks Maxxing Season** hackathon, *Programmable Stock Markets* track.

> Work in progress. The frontend is not in this repo yet.

## How a duel works

```
BUILD  → pick 3–8 B20 stocks and weights (e.g. 40% AAPLc / 30% TSLAc / 20% NVDAc / 10% METAc)
LOCK   → createDuel: index + USDC stake escrowed onchain                      → OPEN
JOIN   → joinDuel: opponent's index + matching stake; start prices for BOTH
         indexes snapshotted from Chainlink in the same tx                    → ACTIVE
SETTLE → after endTime, anyone calls settleDuel; the contract reads end prices
         itself and pays the higher weighted return (pot − 2% fee)             → SETTLED
         no opponent before the join deadline → cancelDuel refunds the creator → CANCELLED
```

## Why it's built this way

- **Permissionless, trust-minimised settlement.** No admin key and no backend-submitted returns. `settleDuel`
  computes both weighted returns onchain. The backend keeper is only a convenience bot calling a public
  function, and anyone else (including the players) can call it too.
- **Corporate-action-safe pricing.** Price = Chainlink NAV × B20 `multiplier()`, read live. A split or a
  reinvested dividend moves NAV and the multiplier in opposite directions, so returns stay continuous.
  Raw NAV would register a split as a crash.
- **Virtual index, USDC-only custody.** Players never hold the B20 stocks through the contract. That avoids
  B20 transfer pauses, blocklists, freeze/seize, and the balance changes that multiplier updates cause.
- **Funds can't get stuck.** Pause only blocks *new* duels. Open duels can always be cancelled. If an oracle
  outage blocks settlement for the whole grace period, `refundDuel` returns both stakes.
- **L2 oracle hygiene.** Per-asset staleness bounds and an optional Chainlink sequencer-uptime check.

## Networks

| | Base mainnet (8453) | Base Sepolia (84532) |
| --- | --- | --- |
| Stake token | Circle USDC `0x8335…2913` | Circle USDC `0x036C…CF7e` |
| Asset ids | real B20 token addresses | the same mainnet B20 addresses |
| Price feed | Coinbase's Chainlink NAV feeds | one `NavRelayFeed` per asset, relaying Coinbase NAV |
| Multiplier | live `multiplier()` on the B20 token | relayed by the same `NavRelayFeed` |

Coinbase's tokenized stocks and their NAV feeds exist only on Base mainnet. On Sepolia, the backend
**NAV relayer** posts the Coinbase API's `nav_price`, `multiplier` and `nav_price_updated_at` into
`NavRelayFeed` contracts. These are Chainlink-V3-compatible, with strictly increasing timestamps,
per-round price-move bounds and round history, so testnet duels track real equities with
mainnet-identical pricing and staleness. No mock contracts are deployed anywhere: test doubles live
only in `contracts/test/`.

## Repo layout

| Path | What |
| --- | --- |
| `contracts/` | Foundry project: `IndexRegistry`, `IndexDuel`, `DuelRegistry`, `NavRelayFeed`, tests, deploy script |
| `backend/` | Node 22 + Express + viem: price API, duel reads, event indexer, leaderboard, settlement keeper, NAV relayer, registry seeder |
| `abi/` | Generated contract ABIs for the frontend |
| `docs/INTEGRATION.md` | Contract call sequence and REST response shapes |

### Contracts

| Contract | Role |
| --- | --- |
| `IndexRegistry` | Whitelist of B20 tokens → NAV feeds, multiplier sources, tiers, and staleness bounds. `getPrice(token)` is reusable price infrastructure |
| `IndexDuel` | USDC escrow and the duel lifecycle: `createDuel` / `joinDuel` / `settleDuel` / `cancelDuel` / `refundDuel` |
| `DuelRegistry` | Stateless pagination lens: hydrated duel pages, status filter, and per-player history |
| `NavRelayFeed` | Testnet only: Chainlink-V3-compatible feed relaying Coinbase NAV and multiplier |

## Run it

```bash
# 1. contracts: build, test, deploy (defaults to Circle USDC + the B20Factory precompile)
cd contracts && npm install && forge build && forge test
# create contracts/.env from .env.example and set PRIVATE_KEY
npm run deploy:sepolia        # or deploy:base

# 2. list the 10 launch tickers from the Coinbase API (on Sepolia this also deploys their NavRelayFeeds)
cd ../backend && npm install
# create backend/.env from .env.example and set KEEPER_PRIVATE_KEY / REGISTRY_OWNER_KEY
npm run seed:registry                 # dry run
npm run seed:registry -- --execute

# 3. API + keeper + NAV relayer (reads contracts/deployments/<chainId>.json)
npm run dev
```
