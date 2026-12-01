# Deploying StockDuel

Backend on **Render** (an always-on Node web service), frontend on **Vercel**. Deploy the backend first: the
frontend's API URL is baked in at build time.

```
Browser ──> Vercel (frontend/, Next.js) ──REST──> Render (backend/, Node 22) ──RPC──> Base Sepolia
```

## 1. Backend on Render

1. Render dashboard → **New → Web Service** → connect GitHub repo `AZAR2305/Base`.
2. Settings:

   | Field | Value |
   | --- | --- |
   | Name | `stockduel-api` (gives `https://stockduel-api.onrender.com`) |
   | Root Directory | `backend` |
   | Runtime | Node |
   | Build Command | `npm ci && npm run build` |
   | Start Command | `node dist/index.js` |
   | Instance type | **Starter** or higher. The free tier sleeps after 15 min idle, which stops the indexer, keeper and relayer timers. |
   | Health Check Path | `/api/health` |

3. **Environment** tab. Add these; mark the two keys and the admin token as secret:

   | Key | Value |
   | --- | --- |
   | `NODE_VERSION` | `22` |
   | `NETWORK` | `base-sepolia` |
   | `RPC_URL` | `https://sepolia.base.org` (a dedicated RPC from Alchemy, QuickNode or CDP is better) |
   | `CORS_ORIGIN` | your Vercel URL, e.g. `https://stockduel.vercel.app` (comma-separate several; `*` while testing) |
   | `INDEX_DUEL_ADDRESS` | `0x7b3fdB57F29492CDce2905d0e4aC74876B1F173D` |
   | `INDEX_REGISTRY_ADDRESS` | `0x4bF8aBE222F58d3dA04610dAc531A49B65fC4C0C` |
   | `DUEL_REGISTRY_ADDRESS` | `0xfCbaAB2c40576bb528e787626Ae2DA84c7f1F88E` |
   | `STAKE_TOKEN_ADDRESS` | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |
   | `START_BLOCK` | `65278010` |
   | `RELAYER_ADDRESS` | `0xaC24DA90B46393323bC84e5A0F44a1DCeb56332F` |
   | `KEEPER_PRIVATE_KEY` | **secret**: the relayer/keeper key (needs Base Sepolia ETH for gas) |
   | `REGISTRY_OWNER_KEY` | **secret**: the contract owner key (only for `set-limits` / `seed:registry`; can be left unset) |
   | `ADMIN_API_TOKEN` | **secret**: any long random string |
   | `RELAY_SOURCE` | `market` for short demo duels (live prices onchain, so results match the live race); `nav` relays only Coinbase NAV, which rarely moves within minutes, so short duels end in draws |
   | `RELAYER_POLL_MS` | `10000` with `RELAY_SOURCE=market`, `60000` with `nav` |
   | `KEEPER_POLL_MS` | `20000` |
   | `KEEPER_CANCEL_EXPIRED` | `true` |
   | `RELAY_MAX_DEVIATION_BPS` | `2500` |
   | `PRICE_CACHE_MS` | `8000` |
   | `INDEXER_POLL_MS` | `15000` |
   | `LOG_CHUNK_SIZE` | `2000` |
   | `HISTORY_SAMPLE_MS` | `5000` (how often a running duel's onchain return is sampled for its chart) |

   Don't set `PORT`: Render provides it and the server reads it.

4. **Deploy**. When it's live, `https://stockduel-api.onrender.com/api/health` returns `"status":"ok"` and the
   log shows `[keeper] ON` and `[relayer] ON`.

5. **Stop any local backend that uses the same key.** Two keepers or relayers signing from one key collide on
   nonces.

## 2. Frontend on Vercel

1. Vercel dashboard → **Add New → Project** → import `AZAR2305/Base`.
2. Settings:

   | Field | Value |
   | --- | --- |
   | Project Name | `stockduel` |
   | Framework Preset | Next.js |
   | Root Directory | `frontend` |
   | Build / Install / Output | defaults |
   | Node.js Version | 22.x |

3. **Environment Variables** (all public, no secrets):

   | Key | Value |
   | --- | --- |
   | `NEXT_PUBLIC_API_URL` | `https://stockduel-api.onrender.com` (your Render URL, no trailing slash) |
   | `NEXT_PUBLIC_CHAIN_ID` | `84532` |
   | `NEXT_PUBLIC_RPC_URL` | `https://sepolia.base.org` |
   | `NEXT_PUBLIC_EXPLORER_URL` | `https://sepolia.basescan.org` |
   | `NEXT_PUBLIC_INDEX_DUEL_ADDRESS` | `0x7b3fdB57F29492CDce2905d0e4aC74876B1F173D` |
   | `NEXT_PUBLIC_INDEX_REGISTRY_ADDRESS` | `0x4bF8aBE222F58d3dA04610dAc531A49B65fC4C0C` |
   | `NEXT_PUBLIC_DUEL_REGISTRY_ADDRESS` | `0xfCbaAB2c40576bb528e787626Ae2DA84c7f1F88E` |
   | `NEXT_PUBLIC_USDC_ADDRESS` | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |
   | `NEXT_PUBLIC_USDC_DECIMALS` | `6` |
   | `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | optional: a free id from cloud.reown.com enables MetaMask / WalletConnect in the connect modal |

4. **Deploy**. Every push to `main` redeploys automatically after that.

5. Put the Vercel URL into Render's `CORS_ORIGIN` and let Render redeploy.

## 3. Check it end to end

- `https://<vercel-url>` loads, and the price table on the landing page fills in (that means the API is reachable
  and CORS is right).
- Create a duel from one wallet and join it from another. After the bell the keeper settles within about 20 s.

If the landing page shows "Can't reach the StockDuel API", check `NEXT_PUBLIC_API_URL` (then redeploy the
frontend: the value is baked in at build time) and `CORS_ORIGIN` on Render.
