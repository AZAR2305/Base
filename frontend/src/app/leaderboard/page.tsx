"use client";

import Link from "next/link";
import { useAccount } from "wagmi";
import { Empty, Notice, PageHead, Ret, Skeleton, Wrap } from "@/components/ui";
import { sameAddr, shortAddr, usdc } from "@/lib/format";
import { useLeaderboard } from "@/lib/hooks";

export default function StandingsPage() {
  const lb = useLeaderboard();
  const { address } = useAccount();
  const rows = lb.data?.leaderboard ?? [];

  return (
    <>
      <PageHead
        title="Standings"
        lede="Every settled duel, scored the tournament way: a win is 1 point, a draw ½. Derived from DuelSettled events onchain."
      />
      <Wrap className="pt-8">
        {lb.isLoading && <Skeleton className="h-96 w-full" />}
        {lb.isError && <Notice tone="error">{(lb.error as Error).message}</Notice>}
        {lb.data && rows.length === 0 && <Empty title="No settled duels yet">Standings fill in after the first duel settles.</Empty>}
        {rows.length > 0 && (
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
                  <th className="py-3 pr-3 font-normal text-right">Net</th>
                  <th className="py-3 font-normal text-right">Streak</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const me = sameAddr(r.address, address);
                  return (
                    <tr key={r.address} className={`border-b border-rule ${me ? "bg-paper" : "hover:bg-paper"}`}>
                      <td className={`py-3 pr-3 ${r.rank <= 3 ? "font-bold" : "text-ink-2"}`}>{r.rank}</td>
                      <td className="py-3 pr-3">
                        <Link href={`/players/${r.address}`} className="font-mono text-[13px] text-ink">
                          {shortAddr(r.address)}
                        </Link>
                        {me && <span className="ml-2 text-[12px] text-ink-3">you</span>}
                      </td>
                      <td className="py-3 pr-3 text-right font-semibold">{(r.wins + r.draws / 2).toFixed(r.draws % 2 ? 1 : 0)}</td>
                      <td className="py-3 pr-3 text-right text-ink-2">
                        {r.wins} · {r.draws} · {r.losses}
                      </td>
                      <td className="py-3 pr-3 text-right">{r.winRate.toFixed(0)}%</td>
                      <td className="py-3 pr-3 text-right"><Ret v={r.avgReturnBps} /></td>
                      <td className="py-3 pr-3 text-right"><Ret v={r.bestReturnBps} /></td>
                      <td className={`py-3 pr-3 text-right ${r.pnlUsdc > 0 ? "text-gain" : r.pnlUsdc < 0 ? "text-loss" : "text-ink-2"}`}>
                        {r.pnlUsdc > 0 ? "+" : r.pnlUsdc < 0 ? "−" : ""}
                        {usdc(Math.abs(r.pnlUsdc))}
                      </td>
                      <td className="py-3 text-right text-ink-2">
                        {r.streak > 0 ? `${r.streak} W` : r.streak < 0 ? `${-r.streak} L` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-4 text-[12px] text-ink-3">Indexed to block {lb.data?.indexedToBlock?.toLocaleString("en-US")}.</p>
          </div>
        )}
      </Wrap>
    </>
  );
}
