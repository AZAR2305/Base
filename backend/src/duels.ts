/**
 * Duel reads via the DuelRegistry lens (one eth_call per page, fully hydrated), serialised to plain
 * JSON for the frontend. Live returns for ACTIVE duels are computed with exactly the same integer math
 * as IndexDuel._markToMarket, from the shared price snapshot — so the chart matches settlement, and it
 * still renders over weekends when the contract's previewReturns() would revert on stale feeds.
 */
import { zeroAddress, formatUnits, type Address } from 'viem';

import { publicClient, contracts } from './chain.js';
import { config } from './config.js';
import { getPrices, symbolMap } from './prices.js';

export const STATUS = ['OPEN', 'ACTIVE', 'SETTLED', 'CANCELLED', 'REFUNDED'] as const;
export type DuelStatus = (typeof STATUS)[number];
export const STATUS_CODE: Record<DuelStatus, number> = { OPEN: 0, ACTIVE: 1, SETTLED: 2, CANCELLED: 3, REFUNDED: 4 };

const WAD = 10n ** 18n;
const BPS = 10_000n;
const STAKE_DECIMALS = 6; // USDC

interface RawPosition {
  token: Address;
  weightBps: number;
  startPrice: bigint;
  endPrice: bigint;
}
interface RawDuelView {
  id: bigint;
  duel: {
    creator: Address;
    createdAt: bigint;
    status: number;
    feeBps: number;
    opponent: Address;
    joinDeadline: bigint;
    winner: Address;
    startTime: bigint;
    endTime: bigint;
    duration: bigint;
    stake: bigint;
    creatorReturn: bigint;
    opponentReturn: bigint;
  };
  creatorPositions: readonly RawPosition[];
  opponentPositions: readonly RawPosition[];
}

export interface PositionJson {
  symbol: string;
  token: Address;
  weightBps: number;
  /** USD per token at join (null while OPEN). */
  startPrice: number | null;
  /** USD per token at settlement (null until SETTLED). */
  endPrice: number | null;
  /** Live price (ACTIVE duels only). */
  currentPrice?: number;
}

export interface DuelJson {
  id: number;
  status: DuelStatus;
  statusCode: number;
  creator: Address;
  opponent: Address | null;
  winner: Address | null;
  isDraw: boolean;
  /** Per-player stake, raw USDC units (string) and human. */
  stake: string;
  stakeUsdc: number;
  potUsdc: number;
  feeBps: number;
  durationSec: number;
  createdAt: number;
  joinDeadline: number;
  startTime: number | null;
  endTime: number | null;
  creatorIndex: PositionJson[];
  opponentIndex: PositionJson[];
  /** Final returns in signed bps (+250 = +2.50%) once SETTLED. */
  creatorReturnBps: number | null;
  opponentReturnBps: number | null;
  /** Mark-to-market for ACTIVE duels. */
  live?: {
    creatorReturnBps: number;
    opponentReturnBps: number;
    leader: 'creator' | 'opponent' | 'tie';
    pricesStale: boolean;
    asOf: number;
  };
  /** ACTIVE and past endTime: anyone (or the keeper) can call settleDuel now. */
  settleable: boolean;
}

// ── math (mirrors IndexDuel) ─────────────────────────────────────────────────

/** Σ weight·(end−start)/start, WAD-scaled — identical rounding to IndexDuel._markToMarket. */
export function weightedReturnWad(legs: { weightBps: number; start: bigint; end: bigint }[]): bigint {
  let acc = 0n;
  for (const l of legs) acc += ((l.end - l.start) * WAD * BigInt(l.weightBps)) / l.start;
  return acc / BPS;
}

export const wadToBps = (wad: bigint): number => Number((wad * BPS) / WAD);
const priceNum = (wad: bigint): number | null => (wad === 0n ? null : Number(formatUnits(wad, 18)));
const addrOrNull = (a: Address): Address | null => (a === zeroAddress ? null : a);

// ── serialisation ────────────────────────────────────────────────────────────

async function serialise(views: readonly RawDuelView[], withLive: boolean): Promise<DuelJson[]> {
  const symbols = await symbolMap();
  const anyActive = withLive && views.some((v) => v.duel.status === STATUS_CODE.ACTIVE);
  const snapshot = anyActive ? await getPrices().catch(() => null) : null;
  const live = new Map(snapshot?.prices.map((p) => [p.token.toLowerCase(), p]));
  const nowSec = Math.floor(Date.now() / 1000);

  return views.map((v) => {
    const d = v.duel;
    const status = STATUS[d.status] ?? 'OPEN';
    const pos = (p: RawPosition): PositionJson => ({
      symbol: symbols.get(p.token.toLowerCase()) ?? p.token,
      token: p.token,
      weightBps: p.weightBps,
      startPrice: priceNum(p.startPrice),
      endPrice: priceNum(p.endPrice),
    });

    const json: DuelJson = {
      id: Number(v.id),
      status,
      statusCode: d.status,
      creator: d.creator,
      opponent: addrOrNull(d.opponent),
      winner: addrOrNull(d.winner),
      isDraw: status === 'SETTLED' && d.winner === zeroAddress,
      stake: d.stake.toString(),
      stakeUsdc: Number(formatUnits(d.stake, STAKE_DECIMALS)),
      potUsdc: Number(formatUnits(d.stake * 2n, STAKE_DECIMALS)),
      feeBps: d.feeBps,
      durationSec: Number(d.duration),
      createdAt: Number(d.createdAt),
      joinDeadline: Number(d.joinDeadline),
      startTime: d.startTime === 0n ? null : Number(d.startTime),
      endTime: d.endTime === 0n ? null : Number(d.endTime),
      creatorIndex: v.creatorPositions.map(pos),
      opponentIndex: v.opponentPositions.map(pos),
      creatorReturnBps: status === 'SETTLED' ? wadToBps(d.creatorReturn) : null,
      opponentReturnBps: status === 'SETTLED' ? wadToBps(d.opponentReturn) : null,
      settleable: status === 'ACTIVE' && nowSec >= Number(d.endTime),
    };

    if (status === 'ACTIVE' && snapshot) {
      const side = (ps: readonly RawPosition[], out: PositionJson[]) => {
        let stale = false;
        const legs = ps.map((p, i) => {
          const lp = live.get(p.token.toLowerCase());
          if (!lp) throw new Error(`no live price for ${p.token}`);
          stale ||= lp.stale;
          out[i].currentPrice = lp.price;
          return { weightBps: p.weightBps, start: p.startPrice, end: BigInt(lp.priceWad) };
        });
        return { ret: weightedReturnWad(legs), stale };
      };
      try {
        const c = side(v.creatorPositions, json.creatorIndex);
        const o = side(v.opponentPositions, json.opponentIndex);
        json.live = {
          creatorReturnBps: wadToBps(c.ret),
          opponentReturnBps: wadToBps(o.ret),
          leader: c.ret === o.ret ? 'tie' : c.ret > o.ret ? 'creator' : 'opponent',
          pricesStale: c.stale || o.stale,
          asOf: snapshot.fetchedAt,
        };
      } catch {
        /* a price is missing — omit live block rather than fail the listing */
      }
    }
    return json;
  });
}

// ── queries ──────────────────────────────────────────────────────────────────

export interface Page<T> {
  items: T[];
  /** Pass back as `cursor`; null when there are no more pages. */
  nextCursor: number | null;
}

export async function listDuels(opts: { cursor?: number; limit?: number; status?: DuelStatus }): Promise<Page<DuelJson>> {
  const cursor = BigInt(opts.cursor ?? 0);
  const size = BigInt(Math.min(Math.max(opts.limit ?? 20, 1), 50));

  const [views, next] =
    opts.status === undefined
      ? await publicClient.readContract({ ...contracts.duelRegistry, functionName: 'getDuels', args: [cursor, size] })
      : await publicClient.readContract({
          ...contracts.duelRegistry,
          functionName: 'getDuelsByStatus',
          args: [STATUS_CODE[opts.status], cursor, size],
        });

  return { items: await serialise(views, true), nextCursor: next === 0n ? null : Number(next) };
}

export async function getDuel(id: number): Promise<DuelJson | null> {
  const total = await publicClient.readContract({ ...contracts.indexDuel, functionName: 'duelCount' });
  if (id < 1 || BigInt(id) > total) return null;
  const view = await publicClient.readContract({
    ...contracts.duelRegistry,
    functionName: 'getDuel',
    args: [BigInt(id)],
  });
  const [json] = await serialise([view], true);
  return json;
}

export async function listPlayerDuels(
  player: Address,
  opts: { offset?: number; limit?: number },
): Promise<{ items: DuelJson[]; total: number }> {
  const [views, total] = await publicClient.readContract({
    ...contracts.duelRegistry,
    functionName: 'getPlayerDuels',
    args: [player, BigInt(opts.offset ?? 0), BigInt(Math.min(Math.max(opts.limit ?? 20, 1), 50))],
  });
  return { items: await serialise(views, true), total: Number(total) };
}

/** Every duel in a status, walking all lens pages (used by the keeper). */
export async function allDuelsInStatus(status: DuelStatus): Promise<RawDuelView[]> {
  const out: RawDuelView[] = [];
  let cursor = 0n;
  for (let guard = 0; guard < 1_000; guard++) {
    const [views, next] = await publicClient.readContract({
      ...contracts.duelRegistry,
      functionName: 'getDuelsByStatus',
      args: [STATUS_CODE[status], cursor, 50n],
    });
    out.push(...views);
    if (next === 0n) break;
    cursor = next;
  }
  return out;
}

export async function protocolStats() {
  const [duelCount, feeBps, minStake, minDuration, maxDuration, maxJoinWindow, grace, paused] = await Promise.all([
    publicClient.readContract({ ...contracts.indexDuel, functionName: 'duelCount' }),
    publicClient.readContract({ ...contracts.indexDuel, functionName: 'feeBps' }),
    publicClient.readContract({ ...contracts.indexDuel, functionName: 'minStake' }),
    publicClient.readContract({ ...contracts.indexDuel, functionName: 'minDuration' }),
    publicClient.readContract({ ...contracts.indexDuel, functionName: 'maxDuration' }),
    publicClient.readContract({ ...contracts.indexDuel, functionName: 'maxJoinWindow' }),
    publicClient.readContract({ ...contracts.indexDuel, functionName: 'settlementGracePeriod' }),
    publicClient.readContract({ ...contracts.indexDuel, functionName: 'paused' }),
  ]);
  return {
    chainId: config.chainId,
    contracts: {
      indexDuel: config.deployment.indexDuel,
      indexRegistry: config.deployment.indexRegistry,
      duelRegistry: config.deployment.duelRegistry,
      stakeToken: config.deployment.stakeToken,
    },
    duelCount: Number(duelCount),
    feeBps,
    limits: {
      minStakeUsdc: Number(formatUnits(minStake, STAKE_DECIMALS)),
      minDurationSec: Number(minDuration),
      maxDurationSec: Number(maxDuration),
      maxJoinWindowSec: Number(maxJoinWindow),
      settlementGracePeriodSec: Number(grace),
    },
    paused,
  };
}
