/**
 * NAV relayer — keeps NavRelayFeed contracts in sync with the Coinbase Tokenized Stocks API.
 *
 * Coinbase's tokenized stocks and their Chainlink NAV feeds only exist on Base mainnet. On Base Sepolia
 * each listed asset is priced by a NavRelayFeed, and this job posts, per asset:
 *   nav_price            -> answer (8 decimals, same as the real feeds)
 *   multiplier           -> multiplier (WAD)
 *   nav_price_updated_at -> updatedAt, so off-hours staleness behaves exactly like mainnet
 *
 * Relay feeds are discovered from the registry (assets whose multiplier source is their own feed), keyed
 * by the real mainnet B20 address, so nothing is hardcoded. The contract bounds per-round price moves; a
 * rejected post (DeviationTooHigh) is logged loudly and never forced through automatically.
 */
import { parseUnits, type Hash } from 'viem';

import { publicClient, walletClient, keeperAccount, txUrl } from './chain.js';
import { config } from './config.js';
import { fetchAllTokens, type TokenRecord } from './coinbase.js';
import { getAssets, type Asset } from './prices.js';
import { navRelayFeedAbi } from './abi/index.js';
import { revertName } from './keeper.js';
import { freshQuote, watch } from './quotes.js';
import { listDuels } from './duels.js';
import { frozenPrices } from './history.js';

let running = false;
let lastRunAt = 0;
let lastError: string | null = null;
let posts = 0;
let feedCount = 0;
let disabledReason: string | null = null;
const rejected = new Map<string, string>();
const lastPostAt = new Map<string, number>();

/** Market mode: an idle feed is refreshed only after this much drift, and at most this often. */
const IDLE_MIN_MOVE_BPS = 5;
const IDLE_MIN_INTERVAL_MS = 60_000;

/** A pinned feed whose value already matches is re-stamped only this often, to stay inside maxStaleness. */
const PINNED_REFRESH_SEC = 24n * 3600n;

async function relayOne(
  asset: Asset,
  rec: TokenRecord,
  chainNow: bigint,
  market?: number,
  minMoveBps = 0,
  pinned = false,
): Promise<boolean> {
  // Market mode (testnet demo): the live market price of the underlying, stamped at the current block.
  const navPrice = market ?? rec.nav_price;
  if (typeof navPrice !== 'number' || !(navPrice > 0)) return false;

  const targetAnswer = BigInt(Math.round(navPrice * 1e8));
  const targetMult = parseUnits(String(rec.multiplier ?? 1), 18);
  const apiTs = market
    ? chainNow
    : rec.nav_price_updated_at
      ? BigInt(Math.floor(Date.parse(rec.nav_price_updated_at) / 1000))
      : 0n;

  const [[, answer, , updatedAt], mult] = await Promise.all([
    publicClient.readContract({ address: asset.feed, abi: navRelayFeedAbi, functionName: 'latestRoundData' }),
    publicClient.readContract({ address: asset.feed, abi: navRelayFeedAbi, functionName: 'multiplier' }),
  ]);
  const valuesChanged = answer !== targetAnswer || mult !== targetMult;
  if (!valuesChanged && updatedAt >= apiTs) return false; // already current
  // Pinned at a bell price: only post when the value differs, or to keep the answer from going stale.
  if (pinned && !valuesChanged && chainNow - updatedAt < PINNED_REFRESH_SEC) return false;
  // Market mode: skip moves too small to matter, so idle feeds don't burn gas on every tick.
  if (market && minMoveBps > 0 && mult === targetMult && answer > 0n) {
    const moveBps = Math.abs(Number(targetAnswer - answer) / Number(answer)) * 10_000;
    if (moveBps < minMoveBps) return false;
  }

  // Timestamps must strictly increase and can't be in the future. If only the multiplier moved
  // without a new NAV print, advance by one second past the last round.
  let ts = apiTs > updatedAt ? apiTs : updatedAt + 1n;
  if (ts > chainNow) ts = chainNow;
  if (ts <= updatedAt) return false;

  try {
    const { request } = await publicClient.simulateContract({
      address: asset.feed,
      abi: navRelayFeedAbi,
      functionName: 'post',
      args: [targetAnswer, targetMult, ts],
      account: keeperAccount!,
    });
    const hash: Hash = await walletClient!.writeContract(request);
    await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
    posts++;
    lastPostAt.set(asset.symbol, Date.now());
    rejected.delete(asset.symbol);
    console.log(
      `[relayer] ${asset.symbol} ${market ? 'market' : 'NAV'} ${Number(answer) / 1e8} -> ${navPrice}` +
        (mult !== targetMult ? `, multiplier -> ${rec.multiplier ?? 1}` : '') +
        ` @ ${new Date(Number(ts) * 1000).toISOString()} ${txUrl(hash)}`,
    );
    return true;
  } catch (err) {
    const name = revertName(err) ?? (err as Error).message.split('\n')[0];
    if (rejected.get(asset.symbol) !== name) {
      const hint =
        name === 'DeviationTooHigh'
          ? ' — move exceeds the feed bound; verify the source, then the feed owner can forcePost()'
          : '';
      console.error(`[relayer] ${asset.symbol} post rejected: ${name}${hint}`);
    }
    rejected.set(asset.symbol, name);
    return false;
  }
}

async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const [tokens, assets, block] = await Promise.all([
      fetchAllTokens(),
      getAssets(true),
      publicClient.getBlock(),
    ]);
    const byAddress = new Map(tokens.map((t) => [t.contract_address.toLowerCase(), t]));
    const relayed = assets.filter((a) => a.relayed);
    feedCount = relayed.length;
    if (config.relaySource !== 'market') {
      for (const asset of relayed) {
        const rec = byAddress.get(asset.token.toLowerCase());
        if (!rec) {
          console.warn(`[relayer] ${asset.symbol} (${asset.token}) not in the Coinbase catalog`);
          continue;
        }
        await relayOne(asset, rec, block.timestamp);
      }
    } else {
      // Market mode (testnet). Keep every listed stock's quote warm so its feed never drifts far from the
      // market (a challenger's start prices are then fair), and track the stocks of running duels closely,
      // so the onchain result follows the race the duel page shows.
      watch(relayed.map((a) => a.symbol));
      const active = await listDuels({ status: 'ACTIVE', limit: 50 }).catch(() => ({ items: [] as { endTime: number | null; creatorIndex: { symbol: string }[]; opponentIndex: { symbol: string }[] }[] }));
      // Only duels still on the clock need live prices. A duel past its bell holds its stocks at the bell
      // price (captured by the race tape) until a player settles it, so the result can't drift after the bell.
      const nowSec = Date.now() / 1000;
      const running = active.items.filter((d) => d.endTime !== null && nowSec < d.endTime);
      const hot = new Set(running.flatMap((d) => [...d.creatorIndex, ...d.opponentIndex].map((l) => l.symbol)));
      const frozen = frozenPrices();
      // Running duels first, so their prices are posted with the least delay.
      const order = [...relayed].sort((x, y) => Number(hot.has(y.symbol)) - Number(hot.has(x.symbol)));
      for (const asset of order) {
        const rec = byAddress.get(asset.token.toLowerCase());
        if (!rec) continue;
        let market = freshQuote(asset.symbol)?.price;
        // A market price far from NAV means the ticker isn't the same security (e.g. SNDK): keep relaying NAV.
        if (market && rec.nav_price && Math.abs(market / rec.nav_price - 1) > 0.2) market = undefined;
        if (market === undefined) {
          if (freshQuote(asset.symbol)) await relayOne(asset, rec, block.timestamp);
          continue;
        }
        const bell = frozen.get(asset.symbol);
        if (!hot.has(asset.symbol) && bell !== undefined && Math.abs(bell / rec.nav_price! - 1) <= 0.2) {
          await relayOne(asset, rec, block.timestamp, bell, 0, true);
          continue;
        }
        if (hot.has(asset.symbol)) {
          await relayOne(asset, rec, block.timestamp, market);
        } else if (Date.now() - (lastPostAt.get(asset.symbol) ?? 0) >= IDLE_MIN_INTERVAL_MS) {
          await relayOne(asset, rec, block.timestamp, market, IDLE_MIN_MOVE_BPS);
        }
      }
    }
    lastError = null;
  } catch (err) {
    lastError = (err as Error).message.split('\n')[0];
    console.warn('[relayer] tick failed:', lastError);
  } finally {
    lastRunAt = Date.now();
    running = false;
  }
}

export async function startRelayer(): Promise<void> {
  if (!config.relayerEnabled) {
    disabledReason = config.chainId === 8453 ? 'mainnet reads Chainlink NAV feeds directly' : 'disabled';
    return;
  }
  if (!walletClient || !keeperAccount) {
    disabledReason = 'KEEPER_PRIVATE_KEY not configured';
    return;
  }
  const assets = await getAssets(true);
  const relayed = assets.filter((a) => a.relayed);
  if (relayed.length === 0) {
    disabledReason = 'no relay-fed assets in the registry (run npm run seed:registry)';
    console.log(`[relayer] idle — ${disabledReason}`);
    // Keep polling: assets may be seeded while the server runs.
  } else {
    const relayer = await publicClient.readContract({
      address: relayed[0].feed,
      abi: navRelayFeedAbi,
      functionName: 'relayer',
    });
    if (relayer.toLowerCase() !== keeperAccount.address.toLowerCase()) {
      disabledReason = `feeds' relayer is ${relayer}, not this key (${keeperAccount.address})`;
      console.warn(`[relayer] OFF — ${disabledReason}`);
      return;
    }
    console.log(`[relayer] ON — relaying ${relayed.length} feeds every ${config.relayerPollMs / 1000}s, source: ${config.relaySource === "market" ? "live market price for watched duels (testnet demo)" : "Coinbase NAV"}`);
  }
  disabledReason = null;
  await tick();
  setInterval(() => void tick(), config.relayerPollMs);
}

export function relayerStatus() {
  return {
    enabled: config.relayerEnabled && disabledReason === null,
    disabledReason,
    feeds: feedCount,
    lastRunAt,
    lastError,
    posts,
    source: config.relaySource,
    rejected: Object.fromEntries(rejected),
  };
}
