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

## Repo layout

| Path | What |
| --- | --- |
| `contracts/` | Foundry project: `IndexRegistry`, `IndexDuel`, `DuelRegistry`, testnet mocks, tests, deploy script |
| `backend/` | Node 22 + Express + viem: price API, duel reads, event indexer, leaderboard, settlement keeper, testnet feed mirror, mainnet registry seeder |
| `abi/` | Generated contract ABIs for the frontend |
| `docs/INTEGRATION.md` | Contract call sequence and REST response shapes |

### Contracts

| Contract | Role |
| --- | --- |
| `IndexRegistry` | Whitelist of B20 tokens → Chainlink NAV feeds, tiers, and staleness bounds. `getPrice(token)` is reusable price infrastructure |
| `IndexDuel` | USDC escrow and the duel lifecycle: `createDuel` / `joinDuel` / `settleDuel` / `cancelDuel` / `refundDuel` |
| `DuelRegistry` | Stateless pagination lens: hydrated duel pages, status filter, and per-player history |

## Run it

```bash
# contracts
cd contracts && npm install && forge build && forge test

# local chain + deploy (10 mock tickers, faucet USDC)
anvil &
PRIVATE_KEY=<anvil key 0> DEPLOY_MOCKS=true npm run deploy:local

# backend (reads contracts/deployments/<chainId>.json)
cd ../backend && npm install && cp .env.example .env   # set NETWORK=local and KEEPER_PRIVATE_KEY
npm run dev
```

**Base Sepolia:** `DEPLOY_MOCKS=true npm run deploy:sepolia`. Coinbase's NAV feeds only exist on Base
mainnet, so testnet uses mock feeds. The backend's **feed mirror** copies the real `nav_price`, update
time, and `multiplier` from the Coinbase Tokenized Stocks API into the mock feeds, so testnet duels
track real equities.

**Base mainnet:** deploy with `STAKE_TOKEN` = USDC and `B20_FACTORY` set, then
`npm run seed:registry -- --execute` in `backend/` to list the real B20 tokens and feeds pulled live from
the Coinbase API.
