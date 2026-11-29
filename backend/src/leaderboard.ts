/**
 * Leaderboard built purely from onchain DuelSettled events (via the indexer).
 * Ranked by wins, then win rate, then cumulative return — per the SRS ("win rate and total return").
 */
import type { Address } from 'viem';
import { indexer, type SettledRecord } from './indexer.js';

export interface LeaderboardEntry {
  rank: number;
  address: Address;
  duels: number;
  wins: number;
  losses: number;
  draws: number;
  /** wins / (wins + losses), 0–100; draws excluded. */
  winRate: number;
  /** Sum of the player's index returns across settled duels, in bps. */
  totalReturnBps: number;
  avgReturnBps: number;
  bestReturnBps: number;
  /** Positive = current win streak, negative = current losing streak. */
  streak: number;
  bestWinStreak: number;
  volumeUsdc: number;
  /** Net P&L in USDC after fees (payouts received − stakes put in). */
  pnlUsdc: number;
  lastPlayedAt: number;
}

type Acc = Omit<LeaderboardEntry, 'rank' | 'winRate' | 'avgReturnBps'>;

export function buildLeaderboard(records: readonly SettledRecord[] = indexer.settled()): LeaderboardEntry[] {
  const byPlayer = new Map<string, Acc>();
  const ordered = [...records].sort((a, b) => a.blockNumber - b.blockNumber || a.duelId - b.duelId);

  const touch = (addr: Address): Acc => {
    const key = addr.toLowerCase();
    let e = byPlayer.get(key);
    if (!e) {
      e = {
        address: addr,
        duels: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        totalReturnBps: 0,
        bestReturnBps: Number.NEGATIVE_INFINITY,
        streak: 0,
        bestWinStreak: 0,
        volumeUsdc: 0,
        pnlUsdc: 0,
        lastPlayedAt: 0,
      };
      byPlayer.set(key, e);
    }
    return e;
  };

  for (const r of ordered) {
    const sides: [Address, number][] = [
      [r.creator, r.creatorReturnBps],
      [r.opponent, r.opponentReturnBps],
    ];
    for (const [addr, ret] of sides) {
      const e = touch(addr);
      e.duels++;
      e.totalReturnBps += ret;
      e.bestReturnBps = Math.max(e.bestReturnBps, ret);
      e.volumeUsdc += r.stakeUsdc;
      e.lastPlayedAt = Math.max(e.lastPlayedAt, r.timestamp);

      if (r.winner === null) {
        e.draws++;
        // streak unchanged on a draw; stake returned in full
      } else if (r.winner.toLowerCase() === addr.toLowerCase()) {
        e.wins++;
        e.streak = e.streak > 0 ? e.streak + 1 : 1;
        e.bestWinStreak = Math.max(e.bestWinStreak, e.streak);
        e.pnlUsdc += r.payoutUsdc - r.stakeUsdc;
      } else {
        e.losses++;
        e.streak = e.streak < 0 ? e.streak - 1 : -1;
        e.pnlUsdc -= r.stakeUsdc;
      }
    }
  }

  return [...byPlayer.values()]
    .map((e) => {
      const decided = e.wins + e.losses;
      return {
        ...e,
        winRate: decided ? Math.round((e.wins / decided) * 1000) / 10 : 0,
        avgReturnBps: e.duels ? Math.round(e.totalReturnBps / e.duels) : 0,
        bestReturnBps: Number.isFinite(e.bestReturnBps) ? e.bestReturnBps : 0,
        pnlUsdc: Math.round(e.pnlUsdc * 1e6) / 1e6,
        volumeUsdc: Math.round(e.volumeUsdc * 1e6) / 1e6,
        rank: 0,
      };
    })
    .sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || b.totalReturnBps - a.totalReturnBps)
    .map((e, i) => ({ ...e, rank: i + 1 }));
}

export function playerStats(address: Address): LeaderboardEntry | null {
  return buildLeaderboard().find((e) => e.address.toLowerCase() === address.toLowerCase()) ?? null;
}
