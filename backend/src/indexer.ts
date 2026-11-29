/**
 * Event indexer for IndexDuel. Polls eth_getLogs in bounded chunks (public Base RPCs reject wide
 * ranges and have no eth_subscribe), decodes every lifecycle event and keeps:
 *   - all DuelSettled records  -> leaderboard
 *   - a rolling recent-activity feed
 *
 * The on-disk file is only a cache: delete it and the indexer rebuilds from `startBlock`.
 * Chain state stays the source of truth.
 */
import fs from 'node:fs';
import path from 'node:path';
import { zeroAddress, formatUnits, type Address, type Hash } from 'viem';

import { publicClient, contracts } from './chain.js';
import { config } from './config.js';

export interface SettledRecord {
  duelId: number;
  winner: Address | null;
  creator: Address;
  opponent: Address;
  creatorReturnBps: number;
  opponentReturnBps: number;
  /** Per-player stake in USDC (derived from payout + fee). */
  stakeUsdc: number;
  payoutUsdc: number;
  feeUsdc: number;
  settledBy: Address;
  blockNumber: number;
  timestamp: number;
  txHash: Hash;
}

export interface ActivityItem {
  type: 'created' | 'joined' | 'settled' | 'cancelled' | 'refunded';
  duelId: number;
  actor: Address;
  blockNumber: number;
  txHash: Hash;
  logIndex: number;
}

interface IndexerState {
  version: 1;
  chainId: number;
  indexDuel: Address;
  lastBlock: number;
  settled: SettledRecord[];
  activity: ActivityItem[];
}

const MAX_ACTIVITY = 200;
const usdc = (v: bigint) => Number(formatUnits(v, 6));

const file = path.join(
  config.cacheDir,
  `indexer-${config.chainId}-${config.deployment.indexDuel.toLowerCase()}.json`,
);

function freshState(): IndexerState {
  return {
    version: 1,
    chainId: config.chainId,
    indexDuel: config.deployment.indexDuel,
    lastBlock: Math.max(config.deployment.startBlock - 1, -1),
    settled: [],
    activity: [],
  };
}

function load(): IndexerState {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8')) as IndexerState;
    if (s.version === 1 && s.chainId === config.chainId) return s;
  } catch {
    /* no cache yet */
  }
  return freshState();
}

let state = load();
let running = false;
let lastSyncAt = 0;
let lastError: string | null = null;
const listeners = new Set<(r: SettledRecord) => void>();

function persist(): void {
  try {
    fs.mkdirSync(config.cacheDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state));
  } catch (err) {
    console.warn('[indexer] could not persist cache:', (err as Error).message);
  }
}

const blockTimes = new Map<bigint, number>();
async function blockTime(n: bigint): Promise<number> {
  let t = blockTimes.get(n);
  if (t === undefined) {
    t = Number((await publicClient.getBlock({ blockNumber: n })).timestamp);
    blockTimes.set(n, t);
  }
  return t;
}

/** Index one block range. */
async function indexRange(fromBlock: bigint, toBlock: bigint): Promise<void> {
  const logs = await publicClient.getContractEvents({ ...contracts.indexDuel, fromBlock, toBlock });
  const seen = new Set(state.activity.map((a) => `${a.txHash}:${a.logIndex}`));

  for (const log of logs) {
    const key = `${log.transactionHash}:${log.logIndex}`;
    if (seen.has(key)) continue; // idempotent across restarts / overlapping ranges
    const base = { blockNumber: Number(log.blockNumber), txHash: log.transactionHash!, logIndex: log.logIndex! };

    switch (log.eventName) {
      case 'DuelCreated':
        state.activity.push({ type: 'created', duelId: Number(log.args.duelId), actor: log.args.creator!, ...base });
        break;
      case 'DuelJoined':
        state.activity.push({ type: 'joined', duelId: Number(log.args.duelId), actor: log.args.opponent!, ...base });
        break;
      case 'DuelCancelled':
        state.activity.push({ type: 'cancelled', duelId: Number(log.args.duelId), actor: log.args.cancelledBy!, ...base });
        break;
      case 'DuelRefunded':
        state.activity.push({ type: 'refunded', duelId: Number(log.args.duelId), actor: log.args.creator!, ...base });
        break;
      case 'DuelSettled': {
        const a = log.args;
        const winner = a.winner === zeroAddress ? null : a.winner!;
        const payout = a.payout!;
        const fee = a.fee!;
        const rec: SettledRecord = {
          duelId: Number(a.duelId),
          winner,
          creator: a.creator!,
          opponent: a.opponent!,
          creatorReturnBps: Number(a.creatorReturnBps),
          opponentReturnBps: Number(a.opponentReturnBps),
          // Draw: payout == stake each. Win: payout + fee == 2 x stake.
          stakeUsdc: winner ? usdc((payout + fee) / 2n) : usdc(payout),
          payoutUsdc: usdc(payout),
          feeUsdc: usdc(fee),
          settledBy: a.settledBy!,
          blockNumber: Number(log.blockNumber),
          timestamp: await blockTime(log.blockNumber!),
          txHash: log.transactionHash!,
        };
        if (!state.settled.some((s) => s.duelId === rec.duelId)) {
          state.settled.push(rec);
          for (const fn of listeners) fn(rec);
        }
        state.activity.push({ type: 'settled', duelId: rec.duelId, actor: a.settledBy!, ...base });
        break;
      }
      default:
        break; // admin events (FeeSet, LimitsSet, Paused…) aren't indexed
    }
  }
  if (state.activity.length > MAX_ACTIVITY) state.activity = state.activity.slice(-MAX_ACTIVITY);
}

/**
 * Current eth_getLogs block span. Starts at LOG_CHUNK_SIZE and shrinks automatically when the RPC
 * reports a lower cap (e.g. the public Base Sepolia endpoint: "eth_getLogs is limited to a 200 range").
 */
let chunkSize = config.logChunkSize;

/** If `err` is a provider block-range limit, return the limit it states. */
function rangeLimit(err: unknown): bigint | null {
  const text = err instanceof Error ? `${err.message} ${(err as { details?: string }).details ?? ''}` : String(err);
  const m = /limited to a (\d+)\s*(?:block)?\s*range|block range (?:is )?(?:too large|exceeds)[^\d]*(\d+)|max(?:imum)? block range[^\d]*(\d+)/i.exec(text);
  const n = m && (m[1] ?? m[2] ?? m[3]);
  return n ? BigInt(n) : null;
}

/** Catch up to the chain head. Safe to call concurrently (re-entrant calls no-op). */
export async function sync(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const head = await publicClient.getBlockNumber();
    let from = BigInt(state.lastBlock + 1);
    while (from <= head) {
      const to = from + chunkSize - 1n > head ? head : from + chunkSize - 1n;
      try {
        await indexRange(from, to);
      } catch (err) {
        const limit = rangeLimit(err);
        if (limit !== null && limit > 0n && limit < chunkSize) {
          console.log(`[indexer] RPC caps eth_getLogs at ${limit} blocks — shrinking chunk from ${chunkSize}`);
          chunkSize = limit;
          continue; // retry the same `from` with the smaller window
        }
        throw err;
      }
      state.lastBlock = Number(to);
      from = to + 1n;
    }
    persist();
    lastSyncAt = Date.now();
    lastError = null;
  } catch (err) {
    lastError = (err as Error).message.split('\n')[0];
    console.warn('[indexer] sync failed (will retry):', lastError);
    persist(); // keep whatever progress was made
  } finally {
    running = false;
  }
}

export function startIndexer(): void {
  const startedFrom = state.lastBlock;
  void sync().then(() => {
    if (lastError === null) {
      console.log(`[indexer] synced blocks ${startedFrom + 1}..${state.lastBlock} (${state.settled.length} settled duels)`);
    }
  });
  setInterval(() => void sync(), config.indexerPollMs);
}

export function onSettled(fn: (r: SettledRecord) => void): void {
  listeners.add(fn);
}

export const indexer = {
  settled: (): readonly SettledRecord[] => state.settled,
  activity: (limit = 50): ActivityItem[] => state.activity.slice(-limit).reverse(),
  status: () => ({ lastBlock: state.lastBlock, lastSyncAt, lastError, settledCount: state.settled.length }),
};
