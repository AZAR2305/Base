import type { Leg } from "@/lib/api";
import { lineup, usd, weight } from "@/lib/format";
import { AssetLogo } from "./AssetLogo";

/** Order for display: heaviest first, or alphabetical when weights are hidden (order would leak them). */
const ordered = <T extends { symbol: string; weightBps: number }>(legs: T[], hide: boolean) =>
  hide ? [...legs].sort((a, b) => a.symbol.localeCompare(b.symbol)) : lineup(legs);

/** Compact one-line basket: "AAPL 40 · TSLA 30 · NVDA 20 +1". Heaviest first; stocks only when weights are hidden. */
export function LineupInline({
  legs,
  max = 3,
  hideWeights = false,
}: {
  legs: { symbol: string; weightBps: number }[];
  max?: number;
  hideWeights?: boolean;
}) {
  const l = ordered(legs, hideWeights);
  if (!l.length) return <span className="text-ink-3">Seat open</span>;
  return (
    <span className="tabular-nums">
      {l.slice(0, max).map((x, i) => (
        <span key={x.symbol}>
          {i > 0 && <span className="text-ink-3"> · </span>}
          <span className="font-medium">{x.symbol.replace(/c$/, "")}</span>
          {!hideWeights && <span className="text-ink-2"> {weight(x.weightBps)}</span>}
        </span>
      ))}
      {l.length > max && <span className="text-ink-3"> +{l.length - max}</span>}
    </span>
  );
}

/** Full basket as an ordered line-up of numbered plates, with start / now / end prices. */
export function LineupTable({
  legs,
  logos,
  hideWeights = false,
}: {
  legs: Leg[];
  logos?: Record<string, string | undefined>;
  hideWeights?: boolean;
}) {
  const l = ordered(legs, hideWeights);
  const anyEnd = l.some((x) => x.endPrice != null);
  return (
    <table className="w-full text-[14px] tabular-nums">
      <thead>
        <tr className="text-left text-[12px] text-ink-3 border-b border-rule">
          <th className="py-2 font-normal w-8">#</th>
          <th className="py-2 font-normal">Stock</th>
          <th className="py-2 font-normal text-right">Weight</th>
          <th className="py-2 font-normal text-right hidden sm:table-cell">Start</th>
          <th className="py-2 font-normal text-right">
            {anyEnd ? "End" : "Now"}
            <span className="sm:hidden"> / start</span>
          </th>
          <th className="py-2 font-normal text-right">Move</th>
        </tr>
      </thead>
      <tbody>
        {l.map((x, i) => {
          const last = x.endPrice ?? x.currentPrice;
          const move = x.startPrice && last ? ((last - x.startPrice) / x.startPrice) * 10000 : null;
          return (
            <tr key={x.symbol} className="border-b border-rule last:border-0">
              <td className="py-2.5 text-ink-3">{i + 1}</td>
              <td className="py-2.5">
                <span className="inline-flex items-center gap-2">
                  <AssetLogo symbol={x.symbol} src={logos?.[x.symbol]} size={20} />
                  <span className="font-medium">{x.symbol}</span>
                </span>
              </td>
              <td className="py-2.5 text-right">
                {hideWeights ? (
                  <span className="text-ink-3" title="Revealed when a challenger joins">
                    Hidden
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 justify-end">
                    <span aria-hidden className="hidden sm:block h-1.5 bg-ink" style={{ width: `${x.weightBps / 125}px` }} />
                    {weight(x.weightBps)}
                  </span>
                )}
              </td>
              <td className="py-2.5 text-right hidden sm:table-cell text-ink-2">{usd(x.startPrice)}</td>
              <td className="py-2.5 text-right">
                {usd(last)}
                <span className="sm:hidden block text-[12px] text-ink-3">from {usd(x.startPrice)}</span>
              </td>
              <td className={`py-2.5 text-right ${move == null || move === 0 ? "text-ink-2" : move > 0 ? "text-gain" : "text-loss"}`}>
                {move == null ? "—" : `${move > 0 ? "+" : move < 0 ? "−" : "±"}${Math.abs(move / 100).toFixed(2)}%`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
