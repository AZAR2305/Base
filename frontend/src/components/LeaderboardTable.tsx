"use client";

import Link from "next/link";
import type { LeaderboardEntry } from "@/lib/api";
import { sameAddr, shortAddr, usdc } from "@/lib/format";
import { Ret } from "./ui";

export const score = (r: LeaderboardEntry) => r.wins + r.draws / 2;

/** Every ranked player, scored 1 / ½ / 0. The viewer's row is highlighted. */
export default function LeaderboardTable({ rows, me }: { rows: LeaderboardEntry[]; me?: string }) {
  return (
    <div className="overflow-x-auto -mx-5 px-5 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[760px] text-[14px] tabular-nums">
        <thead>
          <tr className="text-left text-[12px] text-ink-3 border-b border-ink">
            <th className="py-3 pr-3 font-normal w-12">Rank</th>
            <th className="py-3 pr-3 font-normal">Player</th>
            <th className="py-3 pr-3 font-normal text-right">Score</th>
            <th className="py-3 pr-3 font-normal text-right">W · D · L</th>
            <th className="py-3 pr-3 font-normal text-right">Win rate</th>
            <th className="py-3 pr-3 font-normal text-right">Avg return</th>
            <th className="py-3 pr-3 font-normal text-right">Best</th>
            <th className="py-3 pr-3 font-normal text-right">Volume</th>
            <th className="py-3 pr-3 font-normal text-right">Net</th>
            <th className="py-3 font-normal text-right">Streak</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isMe = sameAddr(r.address, me);
            const s = score(r);
            return (
              <tr key={r.address} className={`border-b border-rule ${isMe ? "bg-ink text-paper" : "hover:bg-paper"}`}>
                <td className={`py-3 pr-3 pl-2 ${r.rank <= 3 ? "font-bold" : isMe ? "" : "text-ink-2"}`}>{r.rank}</td>
                <td className="py-3 pr-3">
                  <Link href={`/players/${r.address}`} className={`font-mono text-[13px] ${isMe ? "text-paper" : "text-ink"}`}>
                    {shortAddr(r.address)}
                  </Link>
                  {isMe && <span className="ml-2 text-[11px] uppercase tracking-[0.06em] px-1.5 py-0.5 bg-paper text-ink">you</span>}
                </td>
                <td className="py-3 pr-3 text-right font-semibold">{s % 1 ? s.toFixed(1) : s}</td>
                <td className={`py-3 pr-3 text-right ${isMe ? "" : "text-ink-2"}`}>
                  {r.wins} · {r.draws} · {r.losses}
                </td>
                <td className="py-3 pr-3 text-right">{r.winRate.toFixed(0)}%</td>
                <td className="py-3 pr-3 text-right">{isMe ? signed(r.avgReturnBps) : <Ret v={r.avgReturnBps} />}</td>
                <td className="py-3 pr-3 text-right">{isMe ? signed(r.bestReturnBps) : <Ret v={r.bestReturnBps} />}</td>
                <td className="py-3 pr-3 text-right">{usdc(r.volumeUsdc, 0)}</td>
                <td className={`py-3 pr-3 text-right font-semibold ${isMe ? "" : r.pnlUsdc > 0 ? "text-gain" : r.pnlUsdc < 0 ? "text-loss" : "text-ink-2"}`}>
                  {r.pnlUsdc > 0 ? "+" : r.pnlUsdc < 0 ? "−" : ""}
                  {usdc(Math.abs(r.pnlUsdc))}
                </td>
                <td className={`py-3 pr-2 text-right ${isMe ? "" : "text-ink-2"}`}>
                  {r.streak > 0 ? `${r.streak} W` : r.streak < 0 ? `${-r.streak} L` : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Signed % without colour, for the inverted (highlighted) row where green/red would lose contrast. */
function signed(v: number) {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "±";
  return `${sign}${Math.abs(v / 100).toFixed(2)}%`;
}
