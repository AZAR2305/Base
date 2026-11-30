# Index Clash: Build. Stake. Clash.

> **Base Stocks Maxxing Season: Programmable Stock Markets track**
>
> *Head-to-head index duels over Coinbase tokenized US stocks on Base. Build a weighted basket, stake USDC, and
> let the contract decide whose basket performed better.*

<p>
  <a href="https://index-clash.vercel.app"><b>▶ Play now: index-clash.vercel.app</b></a>
  &nbsp;·&nbsp; <a href="https://base-s1cd.onrender.com/api/health">API status</a>
  &nbsp;·&nbsp; <a href="https://sepolia.basescan.org/address/0x7b3fdB57F29492CDce2905d0e4aC74876B1F173D">Contract on Basescan</a>
</p>

---

## Live Deployment

### 🔵 Base Sepolia (chain 84532)

All contracts are source-verified on [Sourcify](https://sourcify.dev).

| Contract | Address |
|---|---|
| `IndexDuel` | [`0x7b3fdB57F29492CDce2905d0e4aC74876B1F173D`](https://sepolia.basescan.org/address/0x7b3fdB57F29492CDce2905d0e4aC74876B1F173D) |
| `IndexRegistry` | [`0x4bF8aBE222F58d3dA04610dAc531A49B65fC4C0C`](https://sepolia.basescan.org/address/0x4bF8aBE222F58d3dA04610dAc531A49B65fC4C0C) |
| `DuelRegistry` | [`0xfCbaAB2c40576bb528e787626Ae2DA84c7f1F88E`](https://sepolia.basescan.org/address/0xfCbaAB2c40576bb528e787626Ae2DA84c7f1F88E) |
| Stake token (Circle USDC) | [`0x036CbD53842c5426634e7929541eC2318f3dCF7e`](https://sepolia.basescan.org/address/0x036CbD53842c5426634e7929541eC2318f3dCF7e) |

| Service | Host | URL |
|---|---|---|
| Frontend (Next.js) | Vercel | **https://index-clash.vercel.app** |
| Backend API + keeper + relayer | Render | https://base-s1cd.onrender.com, e.g. [`/api/health`](https://base-s1cd.onrender.com/api/health) |
| Contracts | Base Sepolia | see the table above |

> Explorer: [sepolia.basescan.org](https://sepolia.basescan.org) · Test USDC: [faucet.circle.com](https://faucet.circle.com) (select Base Sepolia)

---

## Pitch

> **▶ Pitch deck: [index-clash.vercel.app/pitch](https://index-clash.vercel.app/pitch)**. Web slides: ← → to
> move, **F** for fullscreen, `/pitch#3` links straight to a slide.

| # | Slide | The point |
|---|---|---|
| 1 | **Index Clash** | "BUILD. CLASH. WIN." Built on Base × Coinbase tokenized stocks × Chainlink NAV × Circle USDC. |
| 2 | **Market opportunity** | Prediction markets show people want to play markets: $44–51B volume in 2025, Bernstein's $1T/year by 2030 forecast, 82.3% casual retail. Every product is a yes/no bet. |
| 3 | **Problem 1: regulation** | Event-betting platforms are being blocked country by country as unlicensed gambling. |
| 4 | **Problem 2: bots** | Bloomberg (Apr 2026): 100,000+ Polymarket accounts lost $1,000+, twice those that made it; bots win. Index Clash locks both baskets before the clock, so there's no order book to front-run. |
| 5 | **Problem 3: dry products** | Yes/no only, no reputation for skill, illiquid, opaque pricing, no way to play real stocks head to head. |
| 6 | **Index Clash** | The first skill-based stock index duel game on Base. White's index VS Black's index, with live prices. |
| 7 | **Track fit** | Base's Programmable Stock Markets ideas list starts with "Build-your-own stock indexes": that's this product, built on NAV × multiplier. |
| 8 | **We've built** | Build your index → stake USDC → opponent builds and matches → best index wins the pot minus 2%. |
| 9 | **Demo** | Live on Base Sepolia at index-clash.vercel.app. |
| 10 | **Thank you** | App, contract and code links. |

Market and problem figures come from the team's research deck and are shown with their sources on the slides.

**One-liner:** *Build an index of real stocks, stake USDC, and clash head to head. The contract reads the prices and
pays the better basket.*

---

## About the Name

**Index Clash** says exactly what happens in the game:

- **Index**: every player builds an *index*, a weighted basket of 3–8 tokenized stocks. It's the same word the
  contracts use (`IndexDuel`, `IndexRegistry`), because the basket is the player's position.
- **Clash**: two indexes go head to head on a clock, and only one takes the pot. It's a duel, not a bet against
  the house.

Inside the app the duel plays out like a chess tournament game: the creator plays **White**, the challenger plays
**Black**, the clock runs while both baskets race, and results are written **1–0 / 0–1 / ½–½**.

> The project started under the working name *StockDuel*; you'll still see it in package names
> (`stockduel-backend`) and a few internal identifiers.

---

## 1. What is Index Clash?

Index Clash is an onchain **stock index duel game** on Base. Two players each build a custom weighted basket of
Coinbase tokenized US stocks (AAPLc, NVDAc, TSLAc, …), lock it with a USDC stake, and the basket with the better
weighted return over the duel window takes the pot.

```
BUILD  →  Pick 3–8 tokenized stocks and assign weights (e.g. 40% NVDAc / 35% TSLAc / 25% METAc)
LOCK   →  createDuel: basket + USDC stake escrowed onchain                         → OPEN
JOIN   →  joinDuel: challenger's own basket + matching stake; start prices for BOTH
          baskets snapshotted from the price feeds in the same transaction         → ACTIVE
RACE   →  Live head-to-head chart: weighted return of each basket, second by second
SETTLE →  After the bell, anyone calls settleDuel; the contract reads end prices itself
          and pays the higher weighted return the pot minus a 2% fee               → SETTLED
```

No house edge, no admin-submitted results. Pure peer-to-peer escrow with settlement math that runs entirely onchain.

**Example payout.** 5 USDC each → 10 USDC pot → 2% fee (0.20 USDC) → **winner receives 9.80 USDC**.
An exact tie refunds both stakes with no fee.

---

## 2. Why Index Clash

### 2.1 The problem with existing ways to "play" the market

- **Prediction markets** reduce a view on the market to a single yes/no outcome. There's no strategy to express.
- **Trading** is solitary, capital-heavy and dominated by speed. There's no head-to-head game layer.
- **Paper-trading and fantasy apps** have no real stakes and no verifiable settlement.

### 2.2 The Index Clash approach

You're not betting on an event. You're **competing with a portfolio thesis**: which basket of real stocks will do
better over the next minute, hour or day. It's structurally closer to a fantasy league for equities, with
real tokenized stocks, real prices and trustless settlement.

| Feature | Prediction markets | Trading apps | **Index Clash** |
|---|---|---|---|
| **Strategy depth** | ✕ Yes/No only | ~ Single positions | ✅ Weighted basket of 3–8 stocks |
| **Head-to-head game** | ✕ None | ✕ None | ✅ 1v1 duels with a clock, leaderboard and streaks |
| **Settlement** | ~ Oracle or committee resolves the event | n/a | ✅ Computed onchain from price feeds; anyone can trigger it |
| **Custody** | ~ Platform-held | ~ Broker-held | ✅ USDC-only escrow in the contract; players never hand over stocks |
| **Corporate actions** | n/a | ~ Broker-adjusted | ✅ NAV × B20 multiplier keeps returns continuous through splits and dividends |
| **Funds stuck?** | ~ Depends on resolution | n/a | ✅ No: cancel, refund-on-oracle-outage and draw refunds are built in |

---

## 3. How Coinbase Tokenized Stocks Power Index Clash

Coinbase tokenized stocks (**B20** tokens) are onchain tokens on Base that track real US equities. Index Clash never
transfers them. It uses their **prices** to score each basket.

```
token price = Chainlink NAV  ×  B20 multiplier()
```

| Piece | Role |
|---|---|
| **Chainlink NAV feed** | The underlying equity's net asset value per share |
| **B20 `multiplier()`** | Live adjustment for splits and reinvested dividends |
| **Product of both** | Continuous price: a 2-for-1 split moves NAV and multiplier in opposite directions, so the price doesn't jump. Raw NAV would read a split as a 50% crash. |

On **Base mainnet** the registry reads Coinbase's Chainlink NAV feeds and the live multiplier directly.
On **Base Sepolia**, where the tokenized stocks don't exist, one `NavRelayFeed` per asset relays Coinbase's NAV and
multiplier from the Coinbase API, with Chainlink-V3 compatibility, strictly increasing timestamps and per-round
move bounds, so testnet duels price exactly like mainnet.

---

## 4. Key Design Decisions

| Decision | Why |
|---|---|
| **Permissionless, trust-minimised settlement** | `settleDuel` computes both weighted returns onchain. The backend keeper is only a convenience bot calling a public function; the players or anyone else can call it too. |
| **Corporate-action-safe pricing** | NAV × multiplier, read live. Returns stay continuous through splits and dividends. |
| **Virtual index, USDC-only custody** | Players never hold the stocks through the contract, which sidesteps B20 transfer pauses, blocklists and multiplier-driven balance changes. |
| **Funds can't get stuck** | Pause blocks only *new* duels. Open duels can always be cancelled. If an oracle outage blocks settlement for the whole grace period, `refundDuel` returns both stakes. |
| **Fee snapshotted per duel** | The 2% fee is recorded at creation (hard cap 10%), so later admin changes can't touch a running duel. |
| **L2 oracle hygiene** | Per-asset staleness bounds and an optional Chainlink sequencer-uptime check. |
| **Short clocks** | Minimum clock is 1 minute (owner-tunable via `setLimits`), maximum 30 days. |

---

## 5. Architecture

```
┌──────────────────────────── User / Browser ─────────────────────────────┐
│  Next.js 15 frontend (React 19, Tailwind CSS v4)                        │
│                                                                         │
│  RainbowKit + wagmi + viem ── wallet + writes straight to IndexDuel     │
│  src/lib/api.ts            ── REST reads from the Index Clash API       │
│  src/lib/tx.ts             ── approve USDC → create / join / settle     │
│  src/lib/live.ts           ── live race, polled every second            │
└──────────────────┬──────────────────────────────────┬───────────────────┘
                   │ REST                              │ wallet txs
                   ▼                                   ▼
┌──────────────── Backend (Node 22 · Express) ────┐   ┌──── Base Sepolia ────┐
│  /api/config /api/assets /api/prices            │   │  IndexDuel           │
│  /api/duels  /api/duels/:id  …/history  …/live  │   │  IndexRegistry       │
│  /api/leaderboard /api/players/:a/* /api/quotes │──▶│  DuelRegistry (lens) │
│                                                 │RPC│  NavRelayFeed × 10   │
│  Indexer  ── DuelCreated/Joined/Settled events  │   │  Circle USDC         │
│  Keeper   ── settles expired duels (~20 s)      │   └──────────────────────┘
│  Relayer  ── Coinbase NAV → NavRelayFeed        │
│  Quotes   ── live market prices for the race UI │
└────────────────────┬────────────────────────────┘
                     │
        Coinbase Tokenized Stocks API · Yahoo Finance (1-minute quotes)
```

---

## 6. Full Sequence Flow

### Duel creation

```mermaid
sequenceDiagram
    actor White as Creator (White)
    participant UI as Frontend
    participant API as Backend
    participant USDC
    participant Duel as IndexDuel

    White->>UI: Pick 3–8 stocks + weights, stake, clock length
    UI->>API: GET /api/assets, /api/prices/snapshot
    API-->>UI: catalog + live prices
    UI->>USDC: approve(IndexDuel, stake)
    UI->>Duel: createDuel(index, stake, duration, joinWindow)
    Note over Duel: stake escrowed · status OPEN
    Duel-->>UI: DuelCreated(duelId)
    UI-->>White: Duel posted · copy invite link
```

### Challenger joins: start prices locked

```mermaid
sequenceDiagram
    actor Black as Challenger (Black)
    participant UI as Frontend
    participant USDC
    participant Duel as IndexDuel
    participant Reg as IndexRegistry

    Black->>UI: Open duel link · build own basket
    UI->>USDC: approve(IndexDuel, stake)
    UI->>Duel: joinDuel(duelId, index)
    Duel->>Reg: getPrice() for every stock in BOTH baskets
    Reg-->>Duel: NAV × multiplier (staleness-checked)
    Note over Duel: start prices snapshotted · status ACTIVE · clock starts
    Duel-->>UI: DuelJoined
```

### Live race

```mermaid
sequenceDiagram
    actor User
    participant UI as Frontend
    participant API as Backend

    loop Every second until the bell
        UI->>API: GET /api/duels/:id/live
        API-->>UI: each basket's weighted return + per-stock moves
        UI->>UI: append point · redraw race chart and clock
    end
```

### Settlement and payout

```mermaid
sequenceDiagram
    participant Keeper as Keeper (or any player)
    participant Duel as IndexDuel
    participant Reg as IndexRegistry
    participant USDC

    loop Every 20 seconds
        Keeper->>Duel: find ACTIVE duels past endTime
    end
    Keeper->>Duel: settleDuel(duelId)
    Duel->>Reg: end prices for every stock
    Duel->>Duel: weighted return = Σ wᵢ · (endᵢ / startᵢ − 1) for each basket
    alt one basket ahead
        Duel->>USDC: transfer(winner, pot − 2% fee)
    else exact draw
        Duel->>USDC: refund both stakes, no fee
    end
    Duel-->>Keeper: DuelSettled(winner, returns, payout)
```

---

## 7. Smart Contracts

Foundry project in [`contracts/`](contracts). Solidity 0.8.26, OpenZeppelin, 56 tests including fuzzing.

### `IndexDuel.sol`: escrow and duel lifecycle

```solidity
// BUILD + LOCK: open a duel with your basket and stake (USDC approval first)
function createDuel(Allocation[] calldata index, uint128 stake, uint64 duration, uint64 joinWindow)
    external returns (uint256 duelId);

// JOIN: matching stake + your own basket; start prices for BOTH baskets snapshotted here
function joinDuel(uint256 duelId, Allocation[] calldata index) external;

// SETTLE: permissionless after endTime; reads end prices, pays the better weighted return
function settleDuel(uint256 duelId) external returns (address winner);

// Creator any time while OPEN, anyone after the join deadline: full refund to the creator
function cancelDuel(uint256 duelId) external;

// Oracle outage past the grace period: both stakes refunded
function refundDuel(uint256 duelId) external;

// Owner: fee (≤ 10%) and limits (min stake, min/max clock, join window, grace period)
function setFee(uint16 feeBps, address feeRecipient) external;
function setLimits(uint128 minStake, uint64 minDuration, uint64 maxDuration, uint64 maxJoinWindow, uint64 grace) external;
```

**Duel lifecycle:**

```
OPEN (0) ──joinDuel──▶ ACTIVE (1) ──settleDuel──▶ SETTLED (2)   winner paid, or ½–½ refund
   │                       │
   └──cancelDuel──▶ CANCELLED (3)
                           └──refundDuel (oracle down past grace)──▶ REFUNDED (4)
```

### `IndexRegistry.sol`: asset whitelist and pricing

Maps each B20 token to its NAV feed, multiplier source, tier and staleness bound. Validates every basket (3–8
distinct active assets, weights summing to exactly 10 000 bps) and exposes `getPrice(token)` as reusable price
infrastructure.

### `DuelRegistry.sol`: pagination lens

Stateless read lens: hydrated duel pages, status filter and per-player history, so the Arena reads in one call.

### `NavRelayFeed.sol`: testnet price relay

Chainlink-V3-compatible feed that relays Coinbase NAV and multiplier on Base Sepolia, with strictly increasing
timestamps and a per-round move bound (`maxDeviationBps`).

---

## 8. Backend API

Node 22 + Express + viem in [`backend/`](backend). Full response shapes are in [docs/INTEGRATION.md](docs/INTEGRATION.md).

| Endpoint | What |
|---|---|
| `GET /api/health` | Liveness, chain, block, indexer cursor |
| `GET /api/config` | Contract addresses, fee, limits (min stake, min/max clock) |
| `GET /api/assets` | Builder catalog: symbol, name, logo, tier, feed |
| `GET /api/prices`, `/api/prices/snapshot` | NAV × multiplier per stock, staleness, `joinable` |
| `GET /api/duels`, `/api/duels/:id` | Duels with live mark-to-market returns |
| `GET /api/duels/:id/history` | Sampled return series for the duel chart |
| `GET /api/duels/:id/live` | Second-by-second race view from live market quotes |
| `GET /api/quotes`, `/api/quotes/series` | Live and last-hour 1-minute market prices |
| `GET /api/leaderboard`, `/api/players/:address/*` | Standings and player history from `DuelSettled` events |
| `GET /api/activity`, `/api/keeper` | Event feed; keeper and relayer status |

Background jobs: **indexer** (events → leaderboard), **keeper** (auto-settles expired duels), **relayer** (Coinbase
NAV → `NavRelayFeed` on testnet; `RELAY_SOURCE=market` relays live market prices for demo duels) and **quotes**
(live prices for the race UI).

---

## 9. Frontend

Next.js app in [`frontend/`](frontend), designed as a chess tournament hall: a duel is a game on the clock, the
creator plays **White** and the challenger **Black**, and results read **1–0 / 0–1 / ½–½**.

| Page | What |
|---|---|
| `/` | Landing: live scoreboard replaying the last hour of real prices, open duels, lifecycle, NAV × multiplier price sheet |
| `/duels` | Arena: pairings table filtered by Open / On the clock / Settled |
| `/create` | Basket builder, stake, clock length (1 min to 30 days), payout breakdown, approve + create |
| `/duels/[id]` | Clock, live race chart, both baskets, and the action for the state: join, settle, cancel, refund |
| `/leaderboard` | Standings scored 1 / ½ / 0 |
| `/profile`, `/players/[address]` | Record, net result and duel history |

---

## 10. Tech Stack

| Layer | Technology |
|---|---|
| Smart contracts | Solidity 0.8.26 · Foundry · OpenZeppelin |
| Chain | Base (mainnet 8453) · Base Sepolia (84532) |
| Stocks | Coinbase tokenized stocks (B20) |
| Prices | Chainlink NAV × B20 multiplier · `NavRelayFeed` on testnet |
| Stake | Circle USDC (6 decimals) |
| Frontend | Next.js 15 · React 19 · TypeScript · Tailwind CSS v4 |
| Wallets | RainbowKit · wagmi · viem (Coinbase Wallet, injected; WalletConnect with a project id) |
| Backend | Node.js 22 · Express · viem |
| Market data | Coinbase Tokenized Stocks API · Yahoo Finance 1-minute quotes (race UI only) |
| Hosting | Render (backend) · Vercel (frontend) |

---

## 11. Repository Structure

```
Base/
├── README.md
├── .gitignore · .gitattributes · .gitmodules
│
├── abi/                          # Generated ABIs (IndexDuel, IndexRegistry, DuelRegistry, NavRelayFeed)
│
├── contracts/                    # Foundry
│   ├── src/
│   │   ├── IndexDuel.sol         # Escrow, lifecycle, onchain settlement
│   │   ├── IndexRegistry.sol     # Asset whitelist → NAV feed × multiplier, basket validation
│   │   ├── DuelRegistry.sol      # Pagination / player-history lens
│   │   ├── feeds/NavRelayFeed.sol
│   │   ├── interfaces/           # AggregatorV3Interface, IB20
│   │   └── libraries/DuelTypes.sol
│   ├── script/Deploy.s.sol
│   ├── test/                     # IndexDuel, IndexRegistry, NavRelayFeed tests + mocks
│   └── deployments/84532.json
│
├── backend/
│   ├── src/
│   │   ├── index.ts              # Express routes
│   │   ├── duels.ts · prices.ts · history.ts · leaderboard.ts
│   │   ├── indexer.ts · keeper.ts · relayer.ts · quotes.ts
│   │   └── chain.ts · config.ts · coinbase.ts
│   ├── scripts/                  # seed-registry, set-limits, export-abis
│   └── .env.example · .env.sepolia.example
│
├── frontend/
│   └── src/
│       ├── app/                  # /, /duels, /duels/[id], /create, /leaderboard, /profile, /players/[address]
│       ├── components/           # HeroDuel, Pairings, BasketBuilder, ClockFaces, ReturnChart, …
│       └── lib/                  # api, tx, live, wagmi, contracts, format, hooks
│
└── docs/
    ├── INTEGRATION.md            # Contract call sequence + REST shapes
    ├── DEPLOY.md                 # Render + Vercel deployment
    └── frontend.env.example
```

---

## 12. Local Development

### Prerequisites

- Node.js 22+
- [Foundry](https://book.getfoundry.sh) (for contracts)
- A Base Sepolia wallet with test ETH, and test USDC from [faucet.circle.com](https://faucet.circle.com)

### 1. Clone and install

```bash
git clone --recursive https://github.com/AZAR2305/Base.git
cd Base
cd contracts && npm install && cd ..
cd backend && npm install && cd ..
cd frontend && npm install && cd ..
```

### 2. Configure environment

```bash
cp backend/.env.sepolia.example backend/.env           # live Base Sepolia addresses, secrets blank
cp frontend/.env.example frontend/.env.local
```

Set `KEEPER_PRIVATE_KEY` in `backend/.env` to enable auto-settlement and the NAV relayer (optional; the API runs
read-only without it).

### 3. Contracts (optional: already deployed on Base Sepolia)

```bash
cd contracts
forge build && forge test
npm run deploy:sepolia                 # needs PRIVATE_KEY in contracts/.env
cd ../backend && npm run seed:registry -- --execute
```

### 4. Start everything

```bash
cd backend && npm run dev              # http://localhost:3001
cd frontend && npm run dev             # http://localhost:3000
```

### 5. End-to-end test flow

1. **Connect wallet** on Base Sepolia (Coinbase Wallet or a browser wallet).
2. **Create a duel**: pick 3–8 stocks, set weights to 100%, choose stake and clock, approve USDC, create.
3. **Join it** from a second wallet with a different basket.
4. **Watch the race**: the duel page shows both baskets' returns updating every second.
5. **Settlement**: after the bell the keeper settles within about 20 s, or press **Settle now**.
6. **Check the result**: winner, final returns, payout and the Basescan link.

---

## 13. Deployment

| Part | Host | Live URL | Deploys from |
|---|---|---|---|
| Frontend | **Vercel** | https://index-clash.vercel.app | `main`, root directory `frontend/` |
| Backend | **Render** (always-on web service) | https://base-s1cd.onrender.com | `main`, root directory `backend/` |
| Contracts | **Base Sepolia** | `IndexDuel` `0x7b3f…173D` | `contracts/` via `npm run deploy:sepolia` |

Every push to `main` redeploys both the frontend and the backend automatically.

**Frontend on Vercel.** Framework preset Next.js, root `frontend/`. Configured entirely through `NEXT_PUBLIC_*`
variables (API URL, chain, contract addresses, USDC). They're public and baked in at build time, so changing one
needs a redeploy.

**Backend on Render.** Build `npm ci && npm run build`, start `node dist/index.js`, health check `/api/health`.
It runs four jobs in one process (API, event indexer, settlement keeper, NAV relayer), so it must be an always-on
instance, not serverless. Secrets (`KEEPER_PRIVATE_KEY`, `ADMIN_API_TOKEN`) live only in Render's environment;
`CORS_ORIGIN` is set to the Vercel URL.

Step-by-step settings and every environment variable: **[docs/DEPLOY.md](docs/DEPLOY.md)**.

---

## 14. Supported Assets

10 Coinbase tokenized stocks. Asset ids are the real Base mainnet B20 addresses on both networks.

| Symbol | Company | Tier |
|---|---|---|
| AAPLc | Apple Inc. | Mega cap |
| MSFTc | Microsoft Corporation | Mega cap |
| NVDAc | NVIDIA Corporation | Mega cap |
| GOOGLc | Alphabet Inc. | Mega cap |
| AMZNc | Amazon.com Inc. | Mega cap |
| METAc | Meta Platforms Inc. | Mega cap |
| TSLAc | Tesla Inc. | Large cap |
| MSTRc | Strategy Inc. | High beta |
| SNDKc | Sandisk Corporation | High beta |
| SPCXc | Space Exploration Technologies Corp. | High beta |

<details>
<summary>B20 addresses and Base Sepolia relay feeds</summary>

| Asset | B20 address (asset id) | `NavRelayFeed` (Base Sepolia) |
| --- | --- | --- |
| AAPLc | `0xb200000000000000000000C2e324d24d7eEcd1fb` | `0x272da796a7444fd03107c987802abc34f3653817` |
| MSFTc | `0xB200000000000000000000Ab99cFa739E253872B` | `0xb5ba54c9b97978ba670d7244418b202f646f4bb2` |
| NVDAc | `0xb20000000000000000000078ee7ce2fE4908108C` | `0x5b32ceb7070783d0bc983766c70a608c140201fe` |
| GOOGLc | `0xb2000000000000000000002D0BA3164cc74f58B7` | `0x5131779baebed7e81bde4168781c0106ae578413` |
| AMZNc | `0xb200000000000000000000d9192b6B456483C2E8` | `0xa381282a643da944536cc36141b933030bcccf32` |
| METAc | `0xb2000000000000000000008bC8786B856E61707C` | `0x160b2bc92a008e33cde53029a2a293571f7c48f0` |
| TSLAc | `0xb2000000000000000000001e800a7f5189430cD0` | `0x078983b9b9af856c08f4e09e42336ae325766436` |
| MSTRc | `0xb2000000000000000000004884b426556b92883d` | `0x3e804d2fcd11586fd17d4626d1a9b02255899d17` |
| SNDKc | `0xb200000000000000000000397293Cb8cda9a10c5` | `0x9fcd7f2a808ba49545004b18061b40406b06789f` |
| SPCXc | `0xb2000000000000000000007b9fcbd005511aCBd5` | `0x79fa901a306e30e1f6769a34cdb982d3770b082e` |

</details>

---

## 15. Links

| Resource | URL |
|---|---|
| Base docs | https://docs.base.org |
| Base Sepolia explorer | https://sepolia.basescan.org |
| Chainlink data feeds | https://docs.chain.link/data-feeds |
| Circle USDC faucet | https://faucet.circle.com |
| RainbowKit | https://rainbowkit.com |
| wagmi / viem | https://wagmi.sh · https://viem.sh |
| Foundry | https://book.getfoundry.sh |

---

## Acknowledgements

- [Base](https://base.org): the L2 the whole game runs on
- [Coinbase](https://www.coinbase.com): tokenized US stocks (B20) and the Tokenized Stocks API
- [Chainlink](https://chain.link): NAV price feeds
- [Circle](https://www.circle.com): USDC stake token

---

*Index Clash · built for the Base Stocks Maxxing Season · Programmable Stock Markets track · [index-clash.vercel.app](https://index-clash.vercel.app)*
