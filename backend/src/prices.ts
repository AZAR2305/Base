/**
 * Price service — onchain first, mirroring exactly what IndexDuel settles against:
 *
 *   price = Chainlink NAV (latestRoundData) x B20 multiplier()      (IndexRegistry.getPrice math)
 *
 * The registry's own getPrice() reverts on stale feeds (correct for settlement), but the UI still wants
 * to show weekend/holiday NAVs, so the backend reads the feed + multiplier itself and flags staleness
 * instead. If an onchain read fails, it falls back to the Coinbase API's nav_price x multiplier.
 */
import { formatUnits, type Address } from 'viem';

import { publicClient, contracts } from './chain.js';
import { aggregatorV3Abi } from './abi/extra.js';
import { apiTokenPrice, getCatalog } from './coinbase.js';
import { config } from './config.js';

export interface Asset {
  symbol: string;
  token: Address;
  feed: Address;
  feedDecimals: number;
  tier: number;
  active: boolean;
  maxStaleness: number;
  /** Contract the multiplier is read from: the B20 token (mainnet) or its NavRelayFeed (testnet). */
  multiplierSource: Address;
  /** True when priced by a NavRelayFeed (Coinbase NAV relayed onto a testnet) rather than Chainlink. */
  relayed: boolean;
  name?: string;
  logoUrl?: string;
  isin?: string;
}

export interface AssetPrice {
  symbol: string;
  token: Address;
  /** USD per token (NAV x multiplier), as a float for display. */
  price: number;
  /** Same price as an exact 18-decimal integer string — matches IndexDuel's start/end prices. */
  priceWad: string;
  navPrice: number;
  multiplier: number;
  /** Unix seconds of the Chainlink answer. */
  updatedAt: number;
  /** True when older than the registry's maxStaleness: IndexDuel would refuse to join/settle on it. */
  stale: boolean;
  source: 'chainlink' | 'nav-relay' | 'coinbase-api';
}

const WAD = 10n ** 18n;

// ── Registry asset list (changes rarely) ──────────────────────────────────────

const ASSETS_TTL_MS = 60_000;
let assetsCache: { at: number; assets: Asset[] } | null = null;

export async function getAssets(force = false): Promise<Asset[]> {
  if (!force && assetsCache && Date.now() - assetsCache.at < ASSETS_TTL_MS) return assetsCache.assets;

  const tokens = await publicClient.readContract({ ...contracts.indexRegistry, functionName: 'getAssetTokens' });
  const infos = await Promise.all(
    tokens.map((t) =>
      publicClient.readContract({ ...contracts.indexRegistry, functionName: 'getAsset', args: [t] }),
    ),
  );

  const meta = await getCatalog().catch(() => null);
  const assets: Asset[] = tokens.map((token, i) => {
    const a = infos[i];
    // Asset ids are real B20 addresses on every network; symbol is a fallback for unlisted metadata.
    const rec = meta?.byAddress.get(token.toLowerCase()) ?? meta?.bySymbol.get(a.symbol);
    return {
      symbol: a.symbol,
      token,
      feed: a.feed,
      feedDecimals: a.feedDecimals,
      tier: a.tier,
      active: a.active,
      maxStaleness: a.maxStaleness,
      multiplierSource: a.multiplierSource,
      relayed: a.multiplierSource.toLowerCase() === a.feed.toLowerCase(),
      name: rec?.name,
      logoUrl: rec?.icon_url,
      isin: rec?.isin,
    };
  });
  assetsCache = { at: Date.now(), assets };
  return assets;
}

export async function symbolMap(): Promise<Map<string, string>> {
  const assets = await getAssets();
  return new Map(assets.map((a) => [a.token.toLowerCase(), a.symbol]));
}

// ── Live prices ───────────────────────────────────────────────────────────────

async function readOnchain(asset: Asset, nowSec: number): Promise<AssetPrice> {
  const [round, multiplier] = await Promise.all([
    publicClient.readContract({ address: asset.feed, abi: aggregatorV3Abi, functionName: 'latestRoundData' }),
    publicClient.readContract({ ...contracts.indexRegistry, functionName: 'multiplierOf', args: [asset.token] }),
  ]);
  const [, answer, , updatedAt] = round;
  if (answer <= 0n) throw new Error(`non-positive answer for ${asset.symbol}`);

  const nav = answer * 10n ** BigInt(18 - asset.feedDecimals);
  const priceWad = (nav * multiplier) / WAD;
  const updated = Number(updatedAt);
  return {
    symbol: asset.symbol,
    token: asset.token,
    price: Number(formatUnits(priceWad, 18)),
    priceWad: priceWad.toString(),
    navPrice: Number(formatUnits(nav, 18)),
    multiplier: Number(formatUnits(multiplier, 18)),
    updatedAt: updated,
    stale: nowSec - updated > asset.maxStaleness,
    source: asset.relayed ? 'nav-relay' : 'chainlink',
  };
}

async function readFromApi(asset: Asset): Promise<AssetPrice | null> {
  const meta = await getCatalog().catch(() => null);
  const rec = meta?.byAddress.get(asset.token.toLowerCase()) ?? meta?.bySymbol.get(asset.symbol);
  const price = rec ? apiTokenPrice(rec) : null;
  if (!rec || price === null) return null;
  const updatedAt = rec.nav_price_updated_at ? Math.floor(Date.parse(rec.nav_price_updated_at) / 1000) : 0;
  return {
    symbol: asset.symbol,
    token: asset.token,
    price,
    priceWad: (BigInt(Math.round(price * 1e8)) * 10n ** 10n).toString(),
    navPrice: rec.nav_price!,
    multiplier: rec.multiplier ?? 1,
    updatedAt,
    stale: Date.now() / 1000 - updatedAt > asset.maxStaleness,
    source: 'coinbase-api',
  };
}

export interface PriceSnapshot {
  prices: AssetPrice[];
  /** Block the onchain reads were served from. */
  blockNumber: string;
  fetchedAt: number;
}

let priceCache: PriceSnapshot | null = null;
let priceInflight: Promise<PriceSnapshot> | null = null;

async function fetchSnapshot(): Promise<PriceSnapshot> {
  const [assets, block] = await Promise.all([getAssets(), publicClient.getBlock()]);
  const nowSec = Number(block.timestamp); // judge staleness by chain time, like the contract does
  const prices = await Promise.all(
    assets.map(async (a) => {
      try {
        return await readOnchain(a, nowSec);
      } catch (err) {
        console.warn(`[prices] onchain read failed for ${a.symbol}, using Coinbase API:`, (err as Error).message);
        return readFromApi(a);
      }
    }),
  );
  return {
    prices: prices.filter((p): p is AssetPrice => p !== null),
    blockNumber: block.number.toString(),
    fetchedAt: Date.now(),
  };
}

/**
 * Cached snapshot (~PRICE_CACHE_MS). Concurrent callers share one upstream fetch.
 * `fresh: true` bypasses the cache (used for the join-time snapshot).
 */
export async function getPrices(opts: { fresh?: boolean } = {}): Promise<PriceSnapshot> {
  if (!opts.fresh && priceCache && Date.now() - priceCache.fetchedAt < config.priceCacheMs) return priceCache;
  priceInflight ??= fetchSnapshot()
    .then((s) => (priceCache = s))
    .finally(() => {
      priceInflight = null;
    });
  try {
    return await priceInflight;
  } catch (err) {
    if (priceCache && !opts.fresh) return priceCache;
    throw err;
  }
}
