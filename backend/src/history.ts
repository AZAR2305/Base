/**
 * The race tape: one shared, server-recorded series per duel, so both players (and anyone watching)
 * see exactly the same chart, during the duel and after it.
 *
 * - Sampled every second while a duel is on the clock, from the same source the duel page shows:
 *   live market quotes in `RELAY_SOURCE=market`, the onchain mark-to-market otherwise.
 * - Nothing is recorded after the bell. On the first tick past the bell the tape closes with a point
 *   exactly at the bell, and each stock's bell price is captured. The relayer then pins those feeds to
 *   the bell price, so whenever a player settles, the contract reads the race as it stood at the bell.
 * - Once settled, the tape ends on the onchain result at the bell.
 */
import fs from 'node:fs';
import path from 'node:path';

import { config } from './config.js';
import { listDuels, type DuelJson } from './duels.js';
import { liveLegs, liveReturn, watch, type LiveLeg } from './quotes.js';

export interface HistoryPoint {
  /** Unix ms. */
  t: number;
  creatorReturnBps: number;
  opponentReturnBps: number;
  stale?: boolean;
}

interface Tape {
  points: HistoryPoint[];
  /** Bell price per symbol, captured from the last sample before the bell (market mode only). */
  bell?: Record<string, number>;
  closed?: boolean;
}

const TICK_MS = 1_000;
const DUEL_REFRESH_MS = Math.max(Number(process.env.HISTORY_SAMPLE_MS) || 5_000, 2_000);
const SAVE_MS = 5_000;
const MAX_POINTS = 3_600;
const file = path.join(config.cacheDir, `tape-${config.chainId}-${config.deployment.indexDuel.toLowerCase()}.json`);
const market = config.relaySource === 'market';

let tapes: Record<string, Tape> = {};
try {
  tapes = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  /* fresh */
}

/** Samples from before the tape existed (older duels), only used to draw their chart, clipped at the bell. */
let legacy: Record<string, HistoryPoint[]> = {};
try {
  legacy = JSON.parse(fs.readFileSync(path.join(config.cacheDir, `history-${config.chainId}-${config.deployment.indexDuel.toLowerCase()}.json`), 'utf8'));
} catch {
  /* none */
}

/** Latest leg prices per running duel, so the bell can be captured from the last pre-bell sample. */
const lastLegs = new Map<number, LiveLeg[]>();
let active: DuelJson[] = [];
let activeAt = 0;
let dirty = false;
let lastSave = 0;

function push(tape: Tape, p: HistoryPoint): void {
  const arr = tape.points;
  const last = arr.at(-1);
  if (last && p.t <= last.t) return;
  // Collapse runs of identical values: move the last point forward instead of stacking duplicates.
  const prev = arr.at(-2);
  if (last && prev && last.creatorReturnBps === p.creatorReturnBps && last.opponentReturnBps === p.opponentReturnBps &&
      prev.creatorReturnBps === p.creatorReturnBps && prev.opponentReturnBps === p.opponentReturnBps) {
    last.t = p.t;
  } else {
    arr.push(p);
  }
  // Long duels: thin the older half rather than dropping the start of the race.
  if (arr.length > MAX_POINTS) {
    const half = Math.floor(arr.length / 2);
    tape.points = [arr[0], ...arr.slice(1, half).filter((_, i) => i % 2 === 1), ...arr.slice(half)];
  }
  dirty = true;
}

function legsOf(d: DuelJson) {
  const map = (l: { symbol: string; weightBps: number }) => ({ symbol: l.symbol, weightBps: l.weightBps });
  return { white: d.creatorIndex.map(map), black: d.opponentIndex.map(map) };
}

async function refreshActive(): Promise<void> {
  const out: DuelJson[] = [];
  let cursor: number | undefined;
  do {
    const page = await listDuels({ status: 'ACTIVE', cursor, limit: 50 });
    out.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  active = out;
  activeAt = Date.now();
}

async function tick(): Promise<void> {
  try {
    if (Date.now() - activeAt >= DUEL_REFRESH_MS) await refreshActive();
    const now = Date.now();
    for (const d of active) {
      if (d.startTime === null || d.endTime === null) continue;
      const startMs = d.startTime * 1000;
      const bellMs = d.endTime * 1000;
      const tape = (tapes[d.id] ??= { points: [{ t: startMs, creatorReturnBps: 0, opponentReturnBps: 0 }] });
      if (tape.closed) continue;

      const { white, black } = legsOf(d);
      if (market) watch([...white, ...black].map((l) => l.symbol));

      if (now < bellMs) {
        let w: number | null = null;
        let b: number | null = null;
        if (market) {
          const wl = liveLegs(white, startMs);
          const bl = liveLegs(black, startMs);
          w = liveReturn(wl);
          b = liveReturn(bl);
          lastLegs.set(d.id, [...wl, ...bl]);
        } else if (d.live) {
          w = d.live.creatorReturnBps;
          b = d.live.opponentReturnBps;
        }
        if (w != null && b != null) push(tape, { t: now, creatorReturnBps: w, opponentReturnBps: b });
        continue;
      }

      // First tick past the bell: close the tape at the bell and capture the bell prices.
      const legs = lastLegs.get(d.id) ?? (market ? [...liveLegs(white, startMs, bellMs), ...liveLegs(black, startMs, bellMs)] : []);
      if (market && legs.length) {
        tape.bell = Object.fromEntries(legs.filter((l) => l.price != null).map((l) => [l.symbol, l.price!]));
      }
      const last = tape.points.at(-1)!;
      const w = market && legs.length ? liveReturn(legs.slice(0, white.length)) : d.live?.creatorReturnBps ?? null;
      const b = market && legs.length ? liveReturn(legs.slice(white.length)) : d.live?.opponentReturnBps ?? null;
      push(tape, { t: bellMs, creatorReturnBps: w ?? last.creatorReturnBps, opponentReturnBps: b ?? last.opponentReturnBps });
      tape.closed = true;
      lastLegs.delete(d.id);
      dirty = true;
      console.log(`[tape] duel ${d.id} closed at the bell`);
    }
    if (dirty && Date.now() - lastSave >= SAVE_MS) {
      fs.mkdirSync(config.cacheDir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(tapes));
      dirty = false;
      lastSave = Date.now();
    }
  } catch (err) {
    console.warn('[tape] tick failed:', (err as Error).message.split('\n')[0]);
  }
}

let busy = false;
export function startHistory(): void {
  setInterval(() => {
    if (busy) return;
    busy = true;
    void tick().finally(() => (busy = false));
  }, TICK_MS);
}

/**
 * Bell prices the relayer should hold feeds at: every stock in a duel whose bell has rung but which
 * nobody has settled yet. Stocks also in a duel still on the clock are left out (that race needs them live).
 */
export function frozenPrices(): Map<string, number> {
  const now = Date.now();
  const running = new Set<string>();
  const frozen = new Map<string, number>();
  for (const d of active) {
    if (d.endTime === null) continue;
    const symbols = [...d.creatorIndex, ...d.opponentIndex].map((l) => l.symbol);
    if (now < d.endTime * 1000) symbols.forEach((s) => running.add(s));
    else for (const [s, p] of Object.entries(tapes[d.id]?.bell ?? {})) frozen.set(s, p);
  }
  for (const s of running) frozen.delete(s);
  return frozen;
}

/** The shared tape: start at 0/0, nothing after the bell, and the onchain result at the bell once settled. */
export function getHistory(duel: DuelJson): HistoryPoint[] {
  if (duel.startTime === null) return [];
  const bellMs = duel.endTime !== null ? duel.endTime * 1000 : Infinity;
  const pts = (tapes[duel.id]?.points ?? legacy[duel.id] ?? []).filter((p) => p.t <= bellMs);
  if (pts.length === 0) pts.push({ t: duel.startTime * 1000, creatorReturnBps: 0, opponentReturnBps: 0 });
  if (duel.status === 'SETTLED' && duel.creatorReturnBps !== null && duel.opponentReturnBps !== null) {
    if (pts.length > 1 && pts.at(-1)!.t === bellMs) pts.pop();
    pts.push({ t: bellMs, creatorReturnBps: duel.creatorReturnBps, opponentReturnBps: duel.opponentReturnBps });
  }
  return pts;
}
