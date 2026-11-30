"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useDuels } from "@/lib/hooks";
import { clockFromDuel, sampleClock } from "@/lib/clock";
import { NETWORK_NAME } from "@/lib/config";
import ClockFaces from "../ClockFaces";
import { ButtonLink, Wrap } from "../ui";

const Clock3D = dynamic(() => import("../Clock3D"), { ssr: false, loading: () => null });

export default function Hero() {
  const active = useDuels("active", 1);
  const [ready3d, setReady3d] = useState(false);
  const state = useMemo(() => {
    const d = active.data?.duels?.[0];
    return d ? clockFromDuel(d) : sampleClock();
  }, [active.data]);

  return (
    <section id="hero" className="relative border-b border-rule overflow-hidden">
      <Wrap className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-8 lg:gap-4 items-center min-h-[calc(100svh-64px)] max-h-[960px] py-10 lg:py-0">
        <div className="max-w-[560px] lg:py-16">
          <h1 className="wide text-[44px] sm:text-[60px] lg:text-[68px] leading-[0.98] font-bold enter">
            Stock baskets, head&nbsp;to&nbsp;head.
          </h1>
          <p className="mt-6 text-[17px] sm:text-[18px] leading-[1.55] text-ink-2 max-w-[48ch] enter-2">
            Weight three to eight tokenized US stocks and stake USDC on them. When a challenger joins, both baskets&rsquo; start
            prices lock onchain. The better weighted return at the bell takes the pot, settled by the contract itself from
            Chainlink NAV.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 enter-2">
            <ButtonLink href="/create" id="hero-create">
              Create a duel
            </ButtonLink>
            <ButtonLink href="/duels" variant="secondary">
              Browse open duels
            </ButtonLink>
          </div>
          <p className="mt-6 text-[14px] text-ink-3 leading-relaxed enter-3">
            2% fee, refunded on a draw. Live on {NETWORK_NAME}.
          </p>
        </div>

        <div className="relative enter-3 flex flex-col items-center">
          <div className="relative w-full h-[320px] sm:h-[420px] lg:h-[500px] -mx-5 sm:mx-0">
            <Clock3D state={state} onReady={() => setReady3d(true)} />
            {!ready3d && (
              <div className="absolute inset-0 flex items-center justify-center px-2 sm:px-8">
                <div className="w-full max-w-[560px]">
                  <ClockFaces state={state} />
                </div>
              </div>
            )}
          </div>
          <div className="-mt-4 sm:-mt-10 flex items-center gap-2 text-[12px]">
            {state.sample ? (
              <span className="px-2 h-6 inline-flex items-center border border-rule bg-paper text-ink-2">Sample duel</span>
            ) : (
              <Link href={`/duels/${state.duelId}`} className="px-2 h-6 inline-flex items-center bg-ink text-paper no-underline">
                <span aria-hidden className="w-1.5 h-1.5 bg-paper mr-2 tick" />
                Live · Duel #{state.duelId}
              </Link>
            )}
          </div>
        </div>
      </Wrap>
    </section>
  );
}
