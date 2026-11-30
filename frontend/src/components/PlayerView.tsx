"use client";

import Pairings from "@/components/Pairings";
import { ButtonLink, Empty, Notice, PageHead, Ret, Skeleton, Stat, Wrap } from "@/components/ui";
import { explorerAddress } from "@/lib/config";
import { shortAddr, usdc } from "@/lib/format";
import { usePlayerDuels, usePlayerStats } from "@/lib/hooks";

export default function PlayerView({ address, own }: { address: string; own: boolean }) {
  const stats = usePlayerStats(address);
  const duels = usePlayerDuels(address);
  const s = stats.data;

  return (
    <>
      <PageHead
        title={own ? "My duels" : `Player ${shortAddr(address)}`}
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
        {stats.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : s ? (
          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-8 border-y border-ink">
            <Stat label="Rank">{s.rank}</Stat>
            <Stat label="Score">{(s.wins + s.draws / 2).toString()}</Stat>
            <Stat label="W · D · L">
              {s.wins} · {s.draws} · {s.losses}
            </Stat>
            <Stat label="Avg return">
              <Ret v={s.avgReturnBps} />
            </Stat>
            <Stat label="Volume">{usdc(s.volumeUsdc, 0)}</Stat>
            <Stat label="Net">
              <span className={s.pnlUsdc > 0 ? "text-gain" : s.pnlUsdc < 0 ? "text-loss" : ""}>
                {s.pnlUsdc > 0 ? "+" : s.pnlUsdc < 0 ? "−" : ""}
                {usdc(Math.abs(s.pnlUsdc))}
              </span>
            </Stat>
          </dl>
        ) : (
          stats.data === null && <p className="text-[14px] text-ink-2 border-y border-rule py-4">No settled duels yet, so no standing.</p>
        )}

        <h2 className="mt-12 mb-4 text-[20px] font-bold">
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
      </Wrap>
    </>
  );
}
