"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import Pairings from "@/components/Pairings";
import { Button, ButtonLink, Empty, Notice, PageHead, Skeleton, Wrap } from "@/components/ui";

const FILTERS = [
  { key: "open", label: "Open" },
  { key: "active", label: "On the clock" },
  { key: "settled", label: "Settled" },
  { key: "", label: "All" },
];

export default function ArenaPage() {
  const [status, setStatus] = useState("open");
  const q = useInfiniteQuery({
    queryKey: ["arena", status],
    queryFn: ({ pageParam }) => api.duels(status || undefined, pageParam, 20),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextCursor,
    refetchInterval: 10_000,
  });
  const duels = q.data?.pages.flatMap((p) => p.duels) ?? [];

  return (
    <>
      <PageHead
        title="Arena"
        lede="Every duel on the contract, newest first. Open duels are waiting for a challenger; join one with your own basket."
      >
        <ButtonLink href="/create">Create a duel</ButtonLink>
      </PageHead>

      <Wrap className="pt-8">
        <div role="tablist" aria-label="Filter duels" className="flex gap-1 overflow-x-auto -mx-5 px-5 sm:mx-0 sm:px-0 mb-6">
          {FILTERS.map((f) => (
            <button
              key={f.key || "all"}
              role="tab"
              aria-selected={status === f.key}
              onClick={() => setStatus(f.key)}
              className={`h-10 px-4 text-[14px] font-medium whitespace-nowrap border transition-colors ${
                status === f.key ? "bg-ink text-paper border-ink" : "border-rule text-ink-2 hover:border-ink hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {q.isLoading && <Skeleton className="h-72 w-full" />}
        {q.isError && <Notice tone="error">{(q.error as Error).message}</Notice>}
        {q.data && (
          <Pairings
            duels={duels}
            emptyNote={
              <Empty title={status === "open" ? "No open duels right now" : "Nothing here yet"}>
                <p className="mb-5">Duels appear here as soon as the indexer sees them onchain.</p>
                <ButtonLink href="/create">Create a duel</ButtonLink>
              </Empty>
            }
          />
        )}
        {q.hasNextPage && (
          <div className="mt-8 flex justify-center">
            <Button variant="secondary" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
              {q.isFetchingNextPage ? "Loading…" : "Load older duels"}
            </Button>
          </div>
        )}
      </Wrap>
    </>
  );
}
