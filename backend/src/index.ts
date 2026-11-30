import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { getAddress, isAddress } from 'viem';

import { config } from './config.js';
import { publicClient } from './chain.js';
import { getAssets, getPrices } from './prices.js';
import { getDuel, listDuels, listPlayerDuels, protocolStats, STATUS, type DuelStatus } from './duels.js';
import { indexer, startIndexer, sync as syncIndexer } from './indexer.js';
import { buildLeaderboard, playerStats } from './leaderboard.js';
import { execute, keeperStatus, startKeeper } from './keeper.js';
import { relayerStatus, startRelayer } from './relayer.js';
import { getHistory, startHistory } from './history.js';
import { candlesSince, liveLegs, liveReturn, liveSeries, quotesStatus, quoteTable, startQuotes, watch } from './quotes.js';

const app = express();
app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',') }));
app.use(express.json({ limit: '32kb' }));

// ── helpers ──────────────────────────────────────────────────────────────────

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Handler = (req: Request, res: Response) => Promise<unknown>;
const route = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

function intParam(v: unknown, name: string, fallback?: number): number {
  if (v === undefined || v === '') {
    if (fallback === undefined) throw new HttpError(400, `${name} is required`);
    return fallback;
  }
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 0) throw new HttpError(400, `${name} must be a non-negative integer`);
  return n;
}

function addressParam(v: string): `0x${string}` {
  if (!isAddress(v, { strict: false })) throw new HttpError(400, 'invalid address');
  return getAddress(v);
}

function statusParam(v: unknown): DuelStatus | undefined {
  if (v === undefined || v === '') return undefined;
  const s = String(v).toUpperCase() as DuelStatus;
  if (!STATUS.includes(s)) throw new HttpError(400, `status must be one of ${STATUS.join(', ')}`);
  return s;
}

// ── meta ─────────────────────────────────────────────────────────────────────

app.get(
  '/api/health',
  route(async (_req, res) => {
    const block = await publicClient.getBlockNumber().catch(() => null);
    res.json({
      status: block === null ? 'degraded' : 'ok',
      network: config.network,
      chainId: config.chainId,
      blockNumber: block?.toString() ?? null,
      indexer: indexer.status(),
      timestamp: Date.now(),
    });
  }),
);

/** Contract addresses, chain, fee and limits — everything the frontend needs to build txs. */
app.get(
  '/api/config',
  route(async (_req, res) => {
    res.json({ success: true, ...(await protocolStats()), explorer: config.explorer });
  }),
);

// ── assets & prices ──────────────────────────────────────────────────────────

/** IndexRegistry whitelist for the Index Builder (symbol, address, logo, tier, active). */
app.get(
  '/api/assets',
  route(async (_req, res) => {
    const assets = await getAssets();
    res.json({ success: true, assets });
  }),
);

/**
 * Live prices (cached ~8s). `prices` is a symbol -> USD map for simple consumers; `assets` carries
 * the full detail (exact 18-dec priceWad, NAV, multiplier, updatedAt, stale flag, source).
 */
app.get(
  '/api/prices',
  route(async (req, res) => {
    const snap = await getPrices({ fresh: req.query.fresh === '1' });
    res.json({
      success: true,
      prices: Object.fromEntries(snap.prices.map((p) => [p.symbol, p.price])),
      assets: snap.prices,
      blockNumber: snap.blockNumber,
      cachedAt: snap.fetchedAt,
      anyStale: snap.prices.some((p) => p.stale),
    });
  }),
);

/**
 * Force-fresh prices. Informational only: the contract snapshots the real start prices itself inside
 * joinDuel, so the frontend can show "you're locking in at ~these prices" without being trusted for it.
 */
app.get(
  '/api/prices/snapshot',
  route(async (_req, res) => {
    const snap = await getPrices({ fresh: true });
    res.json({
      success: true,
      prices: Object.fromEntries(snap.prices.map((p) => [p.symbol, p.price])),
      assets: snap.prices,
      blockNumber: snap.blockNumber,
      timestamp: snap.fetchedAt,
      joinable: snap.prices.every((p) => !p.stale),
    });
  }),
);

// ── duels ────────────────────────────────────────────────────────────────────

/** GET /api/duels?status=open&cursor=&limit=20 — newest first; pass nextCursor back to page. */
app.get(
  '/api/duels',
  route(async (req, res) => {
    const page = await listDuels({
      status: statusParam(req.query.status),
      cursor: intParam(req.query.cursor, 'cursor', 0),
      limit: intParam(req.query.limit, 'limit', 20),
    });
    res.json({ success: true, duels: page.items, nextCursor: page.nextCursor });
  }),
);

app.get(
  '/api/duels/:id',
  route(async (req, res) => {
    const duel = await getDuel(intParam(req.params.id, 'id'));
    if (!duel) throw new HttpError(404, 'duel not found');
    res.json({ success: true, duel });
  }),
);

app.get(
  '/api/duels/:id/history',
  route(async (req, res) => {
    const duel = await getDuel(intParam(req.params.id, 'id'));
    if (!duel) throw new HttpError(404, 'duel not found');
    res.json({ success: true, duelId: duel.id, status: duel.status, points: getHistory(duel) });
  }),
);

// Live market view polled every second by the duel screen. The duel itself is re-read at most every 3 s.
const duelCache = new Map<number, { at: number; duel: NonNullable<Awaited<ReturnType<typeof getDuel>>> }>();
async function cachedDuel(id: number) {
  const hit = duelCache.get(id);
  if (hit && Date.now() - hit.at < 3_000) return hit.duel;
  const duel = await getDuel(id);
  if (duel) duelCache.set(id, { at: Date.now(), duel });
  return duel;
}

/**
 * Indicative live returns from market quotes (not settlement). `?series=1` adds the per-minute
 * series since the start so a freshly opened page can draw the whole race, then append ticks.
 */
app.get(
  '/api/duels/:id/live',
  route(async (req, res) => {
    const duel = await cachedDuel(intParam(req.params.id, 'id'));
    if (!duel) throw new HttpError(404, 'duel not found');
    const white = duel.creatorIndex.map((l) => ({ symbol: l.symbol, weightBps: l.weightBps }));
    const black = duel.opponentIndex.map((l) => ({ symbol: l.symbol, weightBps: l.weightBps }));
    watch([...white, ...black].map((l) => l.symbol));
    const status = quotesStatus();
    if (duel.status !== 'ACTIVE' || !duel.startTime) {
      res.json({ success: true, duelId: duel.id, status: duel.status, marketState: status.marketState, source: status.source });
      return;
    }
    const startMs = duel.startTime * 1000;
    const endMs = Math.min(Date.now(), (duel.endTime ?? 0) * 1000 || Date.now());
    const bellMs = (duel.endTime ?? 0) * 1000 || Infinity;
    const wl = liveLegs(white, startMs, bellMs);
    const bl = liveLegs(black, startMs, bellMs);
    const asOf = Math.max(0, ...[...wl, ...bl].map((l) => l.quoteTs ?? 0));
    res.json({
      success: true,
      duelId: duel.id,
      status: duel.status,
      source: status.source,
      marketState: status.marketState,
      asOf,
      creatorReturnBps: liveReturn(wl),
      opponentReturnBps: liveReturn(bl),
      legs: { creator: wl, opponent: bl },
      nav: duel.live ? { creatorReturnBps: duel.live.creatorReturnBps, opponentReturnBps: duel.live.opponentReturnBps } : null,
      series: req.query.series ? liveSeries(white, black, startMs, endMs) : undefined,
    });
  }),
);

/** Per-minute prices for the last `minutes` (default 60, max 390) — the landing page replays a real race. */
app.get(
  '/api/quotes/series',
  route(async (req, res) => {
    const symbols = typeof req.query.symbols === 'string' ? req.query.symbols.split(',').slice(0, 16) : [];
    if (!symbols.length) throw new HttpError(400, 'symbols is required');
    watch(symbols);
    const minutes = Math.min(intParam(req.query.minutes, 'minutes', 60), 390);
    const from = Date.now() - minutes * 60_000;
    res.json({ success: true, from, marketState: quotesStatus().marketState, series: candlesSince(symbols, from) });
  }),
);

app.get(
  '/api/quotes',
  route(async (req, res) => {
    if (typeof req.query.symbols === 'string') watch(req.query.symbols.split(','));
    res.json({ success: true, ...quotesStatus(), quotes: quoteTable() });
  }),
);

/**
 * Manual settlement trigger (testing / "Settle now" button). settleDuel is permissionless onchain, so
 * this only spends the keeper's gas; guard it with ADMIN_API_TOKEN in production.
 */
app.post(
  '/api/settle/:duelId',
  route(async (req, res) => {
    if (config.adminApiToken && req.get('authorization') !== `Bearer ${config.adminApiToken}`) {
      throw new HttpError(401, 'unauthorized');
    }
    const id = intParam(req.params.duelId, 'duelId');
    const duel = await getDuel(id);
    if (!duel) throw new HttpError(404, 'duel not found');
    if (duel.status !== 'ACTIVE') throw new HttpError(400, `duel is ${duel.status}, not ACTIVE`);
    if (!duel.settleable) throw new HttpError(400, `duel ends at ${duel.endTime} (unix)`);

    const result = await execute('settleDuel', id);
    if (!result.ok) throw new HttpError(result.error === 'StalePrice' ? 409 : 500, result.error ?? 'settlement failed');
    void syncIndexer();
    res.json({ success: true, txHash: result.txHash, duel: await getDuel(id) });
  }),
);

// ── players, leaderboard, activity ───────────────────────────────────────────

app.get(
  '/api/players/:address/duels',
  route(async (req, res) => {
    const player = addressParam(req.params.address);
    const page = await listPlayerDuels(player, {
      offset: intParam(req.query.offset, 'offset', 0),
      limit: intParam(req.query.limit, 'limit', 20),
    });
    res.json({ success: true, duels: page.items, total: page.total });
  }),
);

app.get(
  '/api/players/:address/stats',
  route(async (req, res) => {
    const stats = playerStats(addressParam(req.params.address));
    res.json({ success: true, stats });
  }),
);

app.get(
  '/api/leaderboard',
  route(async (req, res) => {
    const limit = Math.min(intParam(req.query.limit, 'limit', 50), 200);
    res.json({
      success: true,
      leaderboard: buildLeaderboard().slice(0, limit),
      indexedToBlock: indexer.status().lastBlock,
    });
  }),
);

app.get(
  '/api/activity',
  route(async (req, res) => {
    res.json({ success: true, activity: indexer.activity(Math.min(intParam(req.query.limit, 'limit', 50), 200)) });
  }),
);

/** Operational status of the background jobs. */
app.get(
  '/api/keeper',
  route(async (_req, res) => {
    res.json({ success: true, keeper: await keeperStatus(), relayer: relayerStatus(), indexer: indexer.status() });
  }),
);

// ── errors ───────────────────────────────────────────────────────────────────

app.use((_req, res) => res.status(404).json({ success: false, error: 'not found' }));

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ success: false, error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message.split('\n')[0] : String(err);
  console.error('[api]', message);
  res.status(502).json({ success: false, error: message });
});

// ── start ────────────────────────────────────────────────────────────────────

app.listen(config.port, () => {
  const d = config.deployment;
  console.log(`StockDuel backend on :${config.port}`);
  console.log(`  network   ${config.network} (chain ${config.chainId}) via ${config.rpcUrl}`);
  console.log(`  IndexDuel ${d.indexDuel}`);
  console.log(`  Registry  ${d.indexRegistry}`);

  startIndexer();
  startHistory();
  startQuotes();
  void startKeeper();
  void startRelayer().catch((e) => console.warn('[relayer] failed to start:', (e as Error).message));
  void getPrices()
    .then((s) => console.log(`  prices    ${s.prices.length} assets @ block ${s.blockNumber}`))
    .catch((e) => console.warn('  prices    initial fetch failed:', (e as Error).message));
});
