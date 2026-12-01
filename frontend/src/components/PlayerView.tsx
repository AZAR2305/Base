"use client";

import Link from "next/link";
import { useAccount } from "wagmi";
import LeaderboardTable from "@/components/LeaderboardTable";
import Pairings from "@/components/Pairings";
import ProfileStats from "@/components/ProfileStats";
import { ButtonLink, Empty, Notice, PageHead, Skeleton, Wrap } from "@/components/ui";
import { explorerAddress } from "@/lib/config";
import { shortAddr } from "@/lib/format";
import { useLeaderboard, usePlayerDuels, usePlayerStats } from "@/lib/hooks";

export default function PlayerView({ address, own }: { address: string; own: boolean }) {
  const stats = usePlayerStats(address);
  const duels = usePlayerDuels(address);
  const lb = useLeaderboard();
  const { address: viewer } = useAccount();
  const s = stats.data;
  const rows = lb.data?.leaderboard ?? [];

  return (
    <>
      <PageHead
        title={own ? "Profile" : `Player ${shortAddr(address)}`}
        lede={
          <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="font-mono text-[14px] text-ink-2 break-all">
            {address}
          </a>
        }
      >
        {own && <ButtonLink href="/create">Create a duel</ButtonLink>}
      </PageHead>

      <Wrap className="pt-8">
        {stats.isError && <Notice tone="error">{(stats.error as Error).message}</Notice>}
        {stats.isLoading || (s && duels.isLoading) ? (
          <Skeleton className="h-[520px] w-full" />
        ) : s ? (
          <ProfileStats stats={s} duels={duels.data?.duels ?? []} player={address} players={rows.length || s.rank} />
        ) : (
          stats.data === null && <p className="text-[14px] text-ink-2 border-y border-rule py-4">No settled duels yet, so no standing.</p>
        )}

        <h2 className="mt-14 mb-4 text-[20px] font-bold">
          Duels <span className="text-ink-3 font-normal">{duels.data?.total ?? ""}</span>
        </h2>
        {duels.isLoading && <Skeleton className="h-64 w-full" />}
        {duels.isError && <Notice tone="error">{(duels.error as Error).message}</Notice>}
        {duels.data && (
          <Pairings
            duels={duels.data.duels}
            emptyNote={
              <Empty title={own ? "You haven't played yet" : "No duels yet"}>
                {own && (
                  <div className="flex flex-wrap justify-center gap-3 mt-4">
                    <ButtonLink href="/create">Create a duel</ButtonLink>
                    <ButtonLink href="/duels" variant="secondary">
                      Join an open one
                    </ButtonLink>
                  </div>
                )}
              </Empty>
            }
          />
        )}

        <div className="mt-14 mb-4 flex items-baseline justify-between gap-4">
          <h2 className="text-[20px] font-bold">Leaderboard</h2>
          <Link href="/leaderboard" className="text-[14px] text-ink-2">
            Full leaderboard
          </Link>
        </div>
        {lb.isLoading && <Skeleton className="h-48 w-full" />}
        {lb.isError && <Notice tone="error">{(lb.error as Error).message}</Notice>}
        {lb.data && rows.length === 0 && <p className="text-[14px] text-ink-2 border-y border-rule py-4">No settled duels yet.</p>}
        {rows.length > 0 && <LeaderboardTable rows={rows} me={own ? address : viewer} />}
      </Wrap>
    </>
  );
}
