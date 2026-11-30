# Index Clash frontend

Next.js (App Router) + Tailwind v4 + RainbowKit/wagmi/viem. Reads come from the Index Clash API (`../backend`);
writes go straight to `IndexDuel` from the player's wallet.

## Run

```bash
# 1. backend API (read-only is enough to browse; see ../backend/.env.sepolia.example)
cd ../backend && cp .env.sepolia.example .env && npm install && npm run dev   # :3001

# 2. frontend
cd ../frontend
cp .env.example .env.local        # public Base Sepolia values; add NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID for WalletConnect wallets
npm install
npm run dev                       # http://localhost:3000
```

Without a WalletConnect project id, the connect modal offers Coinbase Wallet and the browser's injected wallet.

## Routes

| Route | What |
| --- | --- |
| `/` | Landing: live duel on a 3D chess clock, open duels, lifecycle, the NAV × multiplier price sheet |
| `/duels` | Arena: pairings table filtered by Open / On the clock / Settled / All |
| `/create` | Build a 3–8 stock basket, set stake / clock / join window, approve USDC and `createDuel` |
| `/duels/[id]` | Clock, return chart, both baskets with start/now/end prices, and the action for the state: join, settle, cancel, refund |
| `/leaderboard` | Standings, scored 1 / ½ / 0 from `DuelSettled` events |
| `/profile`, `/players/[address]` | A player's record and duels |

## Design

The visual system ("Tournament Hall"): a duel is a game on the clock. The creator plays White, the challenger plays Black,
results are written 1–0 / 0–1 / ½–½. Gain green, loss red and draw brass are reserved for those states only. Tokens live
in `src/app/globals.css`. The 3D clock is procedural Three.js (`src/lib/three/chessClockModel.ts`) with a flat fallback
(`ClockFaces.tsx`) when WebGL is unavailable.
