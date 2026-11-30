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
import { freshQuote, watch, watchedSymbols } from './quotes.js';

let running = false;
let lastRunAt = 0;
let lastError: string | null = null;
let posts = 0;
let feedCount = 0;
let disabledReason: string | null = null;
const rejected = new Map<string, string>();

async function relayOne(asset: Asset, rec: TokenRecord, chainNow: bigint, market?: number): Promise<void> {
  // Market mode (testnet demo): the live market price of the underlying, stamped at the current block.
  const navPrice = market ?? rec.nav_price;
  if (typeof navPrice !== 'number' || !(navPrice > 0)) return;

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
  if (!valuesChanged && updatedAt >= apiTs) return; // already current

  // Timestamps must strictly increase and can't be in the future. If only the multiplier moved
  // without a new NAV print, advance by one second past the last round.
  let ts = apiTs > updatedAt ? apiTs : updatedAt + 1n;
  if (ts > chainNow) ts = chainNow;
  if (ts <= updatedAt) return;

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
    rejected.delete(asset.symbol);
    console.log(
      `[relayer] ${asset.symbol} ${market ? 'market' : 'NAV'} ${Number(answer) / 1e8} -> ${navPrice}` +
        (mult !== targetMult ? `, multiplier -> ${rec.multiplier ?? 1}` : '') +
        ` @ ${new Date(Number(ts) * 1000).toISOString()} ${txUrl(hash)}`,
    );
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
    if (config.relaySource === 'market') {
      // Every listed stock stays on live prices, so a challenger's picks are already live when they
      // join and the start snapshot never mixes stale NAV with market prices.
      watch(relayed.map((a) => a.symbol));
    }
    const watched = new Set(config.relaySource === 'market' ? watchedSymbols() : []);
    for (const asset of relayed) {
      const rec = byAddress.get(asset.token.toLowerCase());
      if (!rec) {
        console.warn(`[relayer] ${asset.symbol} (${asset.token}) not in the Coinbase catalog`);
        continue;
      }
      // Market mode posts live prices only for stocks in duels someone is watching; the rest keep NAV.
      let market = watched.has(asset.symbol) ? freshQuote(asset.symbol)?.price : undefined;
      // A market price far from NAV means the ticker isn't the same security (e.g. SNDK): keep NAV.
      if (market && rec.nav_price && Math.abs(market / rec.nav_price - 1) > 0.2) market = undefined;
      // In market mode a stale-quote or unwatched feed keeps its last price rather than snapping back to NAV.
      if (config.relaySource === 'market' && market === undefined && watched.has(asset.symbol) && freshQuote(asset.symbol)) {
        // mismatched ticker: fall through and relay NAV as usual
      } else if (config.relaySource === 'market' && market === undefined) continue;
      await relayOne(asset, rec, block.timestamp, market);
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
