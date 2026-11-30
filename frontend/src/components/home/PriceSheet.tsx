"use client";

import { useAssets, usePrices } from "@/lib/hooks";
import { ago, duration, usd } from "@/lib/format";
import { AssetLogo } from "../AssetLogo";
import { AsOf, Notice, Skeleton, Wrap } from "../ui";

export default function PriceSheet() {
  const prices = usePrices();
  const assets = useAssets();
  const logo = (s: string) => assets.data?.find((a) => a.symbol === s)?.logoUrl;
  const name = (s: string) => assets.data?.find((a) => a.symbol === s)?.name;
  const maxStale = Math.min(...(assets.data ?? []).map((a) => a.maxStaleness).filter(Boolean), 345600);
  const bound = duration(maxStale);

  return (
    <section className="py-20 sm:py-28" aria-labelledby="price-h">
      <Wrap className="grid lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] gap-10 lg:gap-16">
        <div>
          <h2 id="price-h" className="wide text-[30px] sm:text-[38px] font-bold leading-[1.05]">
            The price the contract uses
          </h2>
          <p className="mt-4 text-[16px] text-ink-2 leading-relaxed">
            Each stock is priced as Chainlink NAV × the token&rsquo;s live B20 multiplier. A split or a reinvested dividend moves the
            two in opposite directions, so the price stays continuous. Raw NAV would read a 2-for-1 split as a 50% crash.
          </p>
          <p className="mt-4 text-[14px] text-ink-3 leading-relaxed">
            NAV feeds pause outside US market hours. Past the staleness bound, joining and settling wait until prices are fresh again.
          </p>
          <div className="mt-6 flex items-center gap-3">
            {prices.data && (
              <span
                className={`inline-flex items-center gap-2 h-7 px-2.5 text-[13px] font-medium border ${
                  prices.data.joinable === false ? "border-draw text-[#5c4512] bg-draw-tint" : "border-ink text-ink"
                }`}
              >
                <span aria-hidden className={`w-1.5 h-1.5 ${prices.data.joinable === false ? "bg-draw" : "bg-ink"}`} />
                {prices.data.joinable === false
                  ? "Past the staleness bound: joins paused"
                  : `Within the ${bound} staleness bound: duels can start`}
              </span>
            )}
            <AsOf ms={prices.data?.cachedAt} />
          </div>
        </div>

        <div className="overflow-x-auto -mx-5 px-5 sm:mx-0 sm:px-0">
          {prices.isError && <Notice tone="error">{(prices.error as Error).message}</Notice>}
          {prices.isLoading && (
            <div className="border-t border-ink" aria-label="Loading prices">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 py-3 border-b border-rule">
                  <Skeleton className="h-5 w-5 rounded-full" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-16 ml-auto" />
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          )}
          {prices.data && (
            <table className="w-full min-w-[520px] text-[14px] tabular-nums">
              <thead>
                <tr className="text-left text-[12px] text-ink-3 border-b border-ink">
                  <th className="py-3 pr-3 font-normal">Stock</th>
                  <th className="py-3 pr-3 font-normal text-right">NAV</th>
                  <th className="py-3 pr-3 font-normal text-right">× Multiplier</th>
                  <th className="py-3 pr-3 font-normal text-right">= Price</th>
                  <th className="py-3 font-normal text-right">Updated</th>
                </tr>
              </thead>
              <tbody>
                {prices.data.assets.map((a) => (
                  <tr key={a.symbol} className="border-b border-rule">
                    <td className="py-2.5 pr-3">
                      <span className="flex items-center gap-2.5">
                        <AssetLogo symbol={a.symbol} src={logo(a.symbol)} size={22} />
                        <span className="font-semibold">{a.symbol}</span>
                        <span className="hidden sm:inline text-ink-3 truncate max-w-[140px]">{name(a.symbol)}</span>
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right text-ink-2">{usd(a.navPrice)}</td>
                    <td className="py-2.5 pr-3 text-right text-ink-2">{a.multiplier.toFixed(4)}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold">{usd(a.price)}</td>
                    <td className={`py-2.5 text-right ${a.stale ? "text-draw" : "text-ink-3"}`}>
                      {a.stale ? "stale · " : ""}
                      {ago(a.updatedAt * 1000)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Wrap>
    </section>
  );
}
