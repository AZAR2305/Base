/**
 * Testnet feed mirror.
 *
 * Coinbase's tokenized-stock NAV feeds only exist on Base mainnet. On Base Sepolia the deploy script
 * lists MockB20 tokens + MockV3Aggregator feeds instead; this job keeps them faithful to the real thing
 * by copying, from the Coinbase Tokenized Stocks API:
 *   - nav_price            -> MockV3Aggregator answer (8 decimals, like the real feeds)
 *   - nav_price_updated_at -> the round's updatedAt, so weekend/holiday staleness behaves like mainnet
 *   - multiplier           -> MockB20.setMultiplier (WAD), so corporate actions flow through too
 *
 * Set MIRROR_FAITHFUL_TIMESTAMPS=false to stamp with chain time instead (handy for demos on long
 * market closures). Only runs when the deployment has mocks and the key owns them.
 */
import { parseUnits, type Address, type Hash } from 'viem';

import { publicClient, walletClient, keeperAccount } from './chain.js';
import { config } from './config.js';
import { fetchAllTokens, type TokenRecord } from './coinbase.js';
import { mockV3AggregatorAbi, mockB20Abi } from './abi/index.js';

const faithfulTimestamps = !/^(0|false|no|off)$/i.test(process.env.MIRROR_FAITHFUL_TIMESTAMPS ?? 'true');

let running = false;
let lastRunAt = 0;
let lastError: string | null = null;
let updates = 0;
let disabledReason: string | null = null;

async function confirm(hash: Hash): Promise<void> {
  await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
  updates++;
}

async function mirrorOne(
  asset: { symbol: string; token: Address; feed: Address },
  rec: TokenRecord,
  chainNow: bigint,
): Promise<void> {
  if (typeof rec.nav_price !== 'number' || !(rec.nav_price > 0)) return;

  // NAV -> feed
  const targetAnswer = BigInt(Math.round(rec.nav_price * 1e8));
  const realTs = rec.nav_price_updated_at ? BigInt(Math.floor(Date.parse(rec.nav_price_updated_at) / 1000)) : chainNow;
  const targetTs = faithfulTimestamps ? (realTs > chainNow ? chainNow : realTs) : chainNow;

  const [, answer, , updatedAt] = await publicClient.readContract({
    address: asset.feed,
    abi: mockV3AggregatorAbi,
    functionName: 'latestRoundData',
  });
  const needsUpdate = faithfulTimestamps
    ? answer !== targetAnswer || updatedAt !== targetTs
    : answer !== targetAnswer || chainNow - updatedAt > BigInt(config.mirrorHeartbeatSec);
  if (needsUpdate) {
    const { request } = await publicClient.simulateContract({
      address: asset.feed,
      abi: mockV3AggregatorAbi,
      functionName: 'updateRoundData',
      args: [targetAnswer, targetTs],
      account: keeperAccount!,
    });
    await confirm(await walletClient!.writeContract(request));
    console.log(`[mirror] ${asset.symbol} NAV ${Number(answer) / 1e8} -> ${rec.nav_price}`);
  }

  // multiplier -> token
  const targetMult = parseUnits((rec.multiplier ?? 1).toFixed(18), 18);
  const currentMult = await publicClient.readContract({ address: asset.token, abi: mockB20Abi, functionName: 'multiplier' });
  if (currentMult !== targetMult) {
    const { request } = await publicClient.simulateContract({
      address: asset.token,
      abi: mockB20Abi,
      functionName: 'setMultiplier',
      args: [targetMult],
      account: keeperAccount!,
    });
    await confirm(await walletClient!.writeContract(request));
    console.log(`[mirror] ${asset.symbol} multiplier -> ${rec.multiplier ?? 1}`);
  }
}

async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const [tokens, block] = await Promise.all([fetchAllTokens(), publicClient.getBlock()]);
    const bySymbol = new Map(tokens.map((t) => [t.symbol, t]));
    for (const asset of config.deployment.mockAssets) {
      const rec = bySymbol.get(asset.symbol);
      if (!rec) continue;
      try {
        await mirrorOne(asset, rec, block.timestamp);
      } catch (err) {
        console.warn(`[mirror] ${asset.symbol} failed:`, (err as Error).message.split('\n')[0]);
      }
    }
    lastError = null;
  } catch (err) {
    lastError = (err as Error).message.split('\n')[0];
    console.warn('[mirror] tick failed:', lastError);
  } finally {
    lastRunAt = Date.now();
    running = false;
  }
}

export async function startMirror(): Promise<void> {
  if (!config.mirrorEnabled) return;
  if (!config.deployment.mocks || config.deployment.mockAssets.length === 0) {
    disabledReason = 'deployment has no mock assets';
    return;
  }
  if (!walletClient || !keeperAccount) {
    disabledReason = 'KEEPER_PRIVATE_KEY not configured';
    return;
  }
  const owner = await publicClient.readContract({
    address: config.deployment.mockAssets[0].feed,
    abi: mockV3AggregatorAbi,
    functionName: 'owner',
  });
  if (owner.toLowerCase() !== keeperAccount.address.toLowerCase()) {
    disabledReason = `mock feeds are owned by ${owner}, not the keeper ${keeperAccount.address}`;
    console.warn(`[mirror] OFF — ${disabledReason}`);
    return;
  }
  console.log(
    `[mirror] ON — syncing ${config.deployment.mockAssets.length} mock feeds from the Coinbase API every ${config.mirrorPollMs / 1000}s` +
      (faithfulTimestamps ? ' (real timestamps)' : ''),
  );
  await tick();
  setInterval(() => void tick(), config.mirrorPollMs);
}

export function mirrorStatus() {
  return {
    enabled: config.mirrorEnabled && disabledReason === null && config.deployment.mocks,
    disabledReason,
    faithfulTimestamps,
    lastRunAt,
    lastError,
    updates,
  };
}
