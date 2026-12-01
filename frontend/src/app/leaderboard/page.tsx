"use client";

import { useAccount } from "wagmi";
import LeaderboardTable, { score } from "@/components/LeaderboardTable";
import { Empty, Notice, PageHead, Skeleton, Wrap } from "@/components/ui";
import { shortAddr, usdc } from "@/lib/format";
import { useLeaderboard } from "@/lib/hooks";

export default function LeaderboardPage() {
  const lb = useLeaderboard();
  const { address } = useAccount();
  const rows = lb.data?.leaderboard ?? [];

  // Overall numbers across every ranked player. Each settled duel has two players.
  const settled = Math.round(rows.reduce((a, r) => a + r.wins + r.draws + r.losses, 0) / 2);
  const staked = rows.reduce((a, r) => a + r.volumeUsdc, 0);
  const won = rows.reduce((a, r) => a + Math.max(0, r.pnlUsdc), 0);
  const leader = rows[0];

  return (
    <>
      <PageHead
        title="Leaderboard"
        lede="Every player who has settled a duel, scored the tournament way: a win is 1 point, a draw ½. Built from DuelSettled events onchain."
      />
      <Wrap className="pt-8">
        {lb.isLoading && <Skeleton className="h-96 w-full" />}
        {lb.isError && <Notice tone="error">{(lb.error as Error).message}</Notice>}
        {lb.data && rows.length === 0 && <Empty title="No settled duels yet">The leaderboard fills in after the first duel settles.</Empty>}
        {rows.length > 0 && (
          <>
            <dl className="grid grid-cols-2 lg:grid-cols-4 border border-ink bg-paper mb-10">
              {[
                ["Players", String(rows.length)],
                ["Duels settled", String(settled)],
                ["USDC staked", usdc(staked, 0)],
                ["Top player", leader ? shortAddr(leader.address) : "—", leader ? `${score(leader)} pts · ${leader.wins} W ${leader.draws} D ${leader.losses} L` : ""],
              ].map(([k, v, sub], i) => (
                <div key={k} className={`p-5 sm:p-6 border-rule ${i % 2 ? "border-l" : ""} ${i > 1 ? "border-t lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""}`}>
                  <dt className="text-[13px] text-ink-3">{k}</dt>
                  <dd className={`mt-2 font-bold tabular-nums leading-none ${k === "Top player" ? "text-[20px] font-mono" : "text-[34px]"}`}>{v}</dd>
                  {sub && <div className="mt-2 text-[13px] text-ink-2 tabular-nums">{sub}</div>}
                </div>
              ))}
            </dl>
            <LeaderboardTable rows={rows} me={address} />
            <p className="mt-4 text-[12px] text-ink-3">
              {usdc(won)} won by players above their own stakes · indexed to block {lb.data?.indexedToBlock?.toLocaleString("en-US")}.
            </p>
          </>
        )}
      </Wrap>
    </>
  );
}
