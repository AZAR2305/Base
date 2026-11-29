/**
 * Samples live mark-to-market for ACTIVE duels so the Duel Detail page can draw its head-to-head chart.
 * Points are a convenience cache (like the indexer's): the authoritative numbers are the start prices
 * stored onchain at join and the end prices written at settlement.
 */
import fs from 'node:fs';
import path from 'node:path';

import { config } from './config.js';
import { listDuels, type DuelJson } from './duels.js';

export interface HistoryPoint {
  /** Unix ms. */
  t: number;
  creatorReturnBps: number;
  opponentReturnBps: number;
  stale?: boolean;
}

const SAMPLE_MS = Math.max(Number(process.env.HISTORY_SAMPLE_MS) || 30_000, 1_000);
const MAX_POINTS = 2_880; // 24h at 30s
const file = path.join(config.cacheDir, `history-${config.chainId}-${config.deployment.indexDuel.toLowerCase()}.json`);

let series: Record<string, HistoryPoint[]> = {};
try {
  series = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  /* fresh */
}

function push(id: number, p: HistoryPoint): void {
  const arr = (series[id] ??= []);
  const last = arr.at(-1);
  // Skip unchanged points (NAV feeds update on deviation/heartbeat, so most samples repeat).
  if (last && last.creatorReturnBps === p.creatorReturnBps && last.opponentReturnBps === p.opponentReturnBps && arr.length > 1) {
    last.t = p.t;
    return;
  }
  arr.push(p);
  if (arr.length > MAX_POINTS) arr.splice(0, arr.length - MAX_POINTS);
}

async function sample(): Promise<void> {
  try {
    let cursor: number | undefined;
    do {
      const page = await listDuels({ status: 'ACTIVE', cursor, limit: 50 });
      for (const d of page.items) {
        if (!d.live || d.startTime === null) continue;
        if (!series[d.id]) push(d.id, { t: d.startTime * 1000, creatorReturnBps: 0, opponentReturnBps: 0 });
        push(d.id, {
          t: Date.now(),
          creatorReturnBps: d.live.creatorReturnBps,
          opponentReturnBps: d.live.opponentReturnBps,
          ...(d.live.pricesStale ? { stale: true } : {}),
        });
      }
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    fs.mkdirSync(config.cacheDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(series));
  } catch (err) {
    console.warn('[history] sample failed:', (err as Error).message.split('\n')[0]);
  }
}

export function startHistory(): void {
  void sample();
  setInterval(() => void sample(), SAMPLE_MS);
}

/** Sampled series, anchored at 0/0 on join and closed with the onchain final result once settled. */
export function getHistory(duel: DuelJson): HistoryPoint[] {
  const pts = [...(series[duel.id] ?? [])];
  if (pts.length === 0 && duel.startTime !== null) {
    pts.push({ t: duel.startTime * 1000, creatorReturnBps: 0, opponentReturnBps: 0 });
  }
  if (duel.status === 'SETTLED' && duel.endTime !== null) {
    pts.push({ t: duel.endTime * 1000, creatorReturnBps: duel.creatorReturnBps!, opponentReturnBps: duel.opponentReturnBps! });
  } else if (duel.live) {
    pts.push({ t: Date.now(), creatorReturnBps: duel.live.creatorReturnBps, opponentReturnBps: duel.live.opponentReturnBps });
  }
  return pts;
}
