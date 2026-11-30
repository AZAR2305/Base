"use client";

import Link from "next/link";
import { useDuels } from "@/lib/hooks";
import Pairings from "../Pairings";
import { ButtonLink, Empty, Notice, Skeleton, Wrap } from "../ui";

export default function OpenBoards() {
  const open = useDuels("open", 6);
  return (
    <section className="py-20 sm:py-28" aria-labelledby="open-h">
      <Wrap>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div className="max-w-[560px]">
            <h2 id="open-h" className="wide text-[30px] sm:text-[38px] font-bold leading-[1.05]">
              Open duels waiting for a challenger
            </h2>
            <p className="mt-3 text-[16px] text-ink-2 leading-relaxed">
              Each one has White&rsquo;s basket and stake locked. Join with your own basket and a matching stake; the clock starts in
              the same transaction.
            </p>
          </div>
          <Link href="/duels" className="text-[15px] font-medium text-ink">
            See every duel
          </Link>
        </div>
        {open.isLoading && <Skeleton className="h-56 w-full" />}
        {open.isError && <Notice tone="error">{(open.error as Error).message}</Notice>}
        {open.data && (
          <Pairings
            duels={open.data.duels}
            emptyNote={
              <Empty title="No open duels right now">
                <p className="mb-5">Start one and it shows up here for anyone to accept.</p>
                <ButtonLink href="/create">Create a duel</ButtonLink>
              </Empty>
            }
          />
        )}
      </Wrap>
    </section>
  );
}
