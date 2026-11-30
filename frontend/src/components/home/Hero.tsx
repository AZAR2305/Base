"use client";

import { useDuels } from "@/lib/hooks";
import { NETWORK_NAME } from "@/lib/config";
import HeroDuel from "./HeroDuel";
import { ButtonLink, Wrap } from "../ui";

export default function Hero() {
  const active = useDuels("active", 1);
  const live = !!active.data?.duels?.length;

  return (
    <section id="hero" className="relative border-b border-rule overflow-hidden">
      <Wrap className="grid grid-cols-1 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] gap-10 lg:gap-16 items-center lg:min-h-[calc(100svh-64px)] lg:max-h-[960px] py-12 lg:py-0">
        <div className="min-w-0 max-w-[560px] lg:py-16">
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

        <div className="enter-3 min-w-0 w-full max-w-[520px] lg:justify-self-end">
          <HeroDuel />
          <p className="mt-3 text-[12px] text-ink-3 leading-relaxed">
            {live
              ? "A duel on the clock right now, on live market prices."
              : "Example baskets, priced live from the market against each stock's last onchain price."}
          </p>
        </div>
      </Wrap>
    </section>
  );
}
