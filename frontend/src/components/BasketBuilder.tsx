"use client";

import { Minus, Plus, X } from "lucide-react";
import { useMemo } from "react";
import type { Asset } from "@/lib/api";
import { useAssets, usePrices } from "@/lib/hooks";
import { usd, weight } from "@/lib/format";
import { AssetLogo } from "./AssetLogo";
import { AsOf, Notice, Skeleton } from "./ui";

export interface Pick {
  symbol: string;
  token: `0x${string}`;
  weightBps: number;
}

export const MIN_LEGS = 3;
export const MAX_LEGS = 8;

export function basketIssue(picks: Pick[]): string | null {
  if (picks.length < MIN_LEGS) return `Pick at least ${MIN_LEGS} stocks (${picks.length} so far).`;
  if (picks.length > MAX_LEGS) return `At most ${MAX_LEGS} stocks.`;
  if (picks.some((p) => p.weightBps <= 0)) return "Every stock needs a weight above 0%.";
  const sum = picks.reduce((a, p) => a + p.weightBps, 0);
  if (sum !== 10000) return sum < 10000 ? `${weight(10000 - sum)} still to allocate.` : `${weight(sum - 10000)} over 100%.`;
  return null;
}

function evenSplit(picks: Pick[]): Pick[] {
  if (!picks.length) return picks;
  const each = Math.floor(10000 / picks.length / 100) * 100;
  const rest = 10000 - each * picks.length;
  return picks.map((p, i) => ({ ...p, weightBps: each + (i === 0 ? rest : 0) }));
}

const TIER = { 1: "Mega cap", 2: "Large cap", 3: "High beta" } as Record<number, string>;

export default function BasketBuilder({ value, onChange }: { value: Pick[]; onChange: (p: Pick[]) => void }) {
  const assets = useAssets();
  const prices = usePrices();
  const active = useMemo(() => (assets.data ?? []).filter((a) => a.active), [assets.data]);
  const priceOf = (s: string) => prices.data?.assets.find((p) => p.symbol === s);
  const logoOf = (s: string) => active.find((a) => a.symbol === s)?.logoUrl;
  const picked = (s: string) => value.some((p) => p.symbol === s);
  const sum = value.reduce((a, p) => a + p.weightBps, 0);

  const toggle = (a: Asset) => {
    if (picked(a.symbol)) onChange(evenSplit(value.filter((p) => p.symbol !== a.symbol)));
    else if (value.length < MAX_LEGS) onChange(evenSplit([...value, { symbol: a.symbol, token: a.token, weightBps: 0 }]));
  };
  const setWeight = (symbol: string, pct: number) => {
    const bpsVal = Math.max(0, Math.min(10000, Math.round(pct * 100)));
    onChange(value.map((p) => (p.symbol === symbol ? { ...p, weightBps: bpsVal } : p)));
  };
  const nudge = (symbol: string, delta: number) => {
    const p = value.find((x) => x.symbol === symbol);
    if (p) setWeight(symbol, (p.weightBps + delta) / 100);
  };

  if (assets.isError) return <Notice tone="error">{(assets.error as Error).message}</Notice>;

  return (
    <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr]">
      {/* Catalog */}
      <section aria-labelledby="catalog-h">
        <div className="flex items-baseline justify-between gap-4 mb-3">
          <h3 id="catalog-h" className="text-[15px] font-semibold">
            Tokenized stocks
          </h3>
          <AsOf ms={prices.data?.cachedAt} stale={prices.data?.anyStale} />
        </div>
        <div className="border-t border-ink">
          {assets.isLoading &&
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="py-3 border-b border-rule">
                <Skeleton className="h-6 w-full" />
              </div>
            ))}
          {active.map((a) => {
            const on = picked(a.symbol);
            const full = !on && value.length >= MAX_LEGS;
            const p = priceOf(a.symbol);
            return (
              <button
                key={a.symbol}
                type="button"
                onClick={() => toggle(a)}
                disabled={full}
                aria-pressed={on}
                className={`w-full grid grid-cols-[auto_1fr_auto_auto] items-center gap-3 py-3 px-2 -mx-2 border-b border-rule text-left transition-colors disabled:opacity-40 ${
                  on ? "bg-paper" : "hover:bg-paper"
                }`}
              >
                <AssetLogo symbol={a.symbol} src={a.logoUrl} size={28} />
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold">{a.symbol}</span>
                  <span className="block text-[13px] text-ink-2 truncate">
                    {a.name ?? a.symbol} · {TIER[a.tier] ?? `Tier ${a.tier}`}
                  </span>
                </span>
                <span className="text-right text-[14px] tabular-nums">
                  {prices.isLoading ? <Skeleton className="h-4 w-16" /> : usd(p?.price)}
                  {p?.stale && <span className="block text-[11px] text-draw">stale</span>}
                </span>
                <span
                  aria-hidden
                  className={`w-8 h-8 inline-flex items-center justify-center border ${on ? "bg-ink border-ink text-paper" : "border-rule text-ink"}`}
                >
                  {on ? <X size={16} strokeWidth={2} /> : <Plus size={16} strokeWidth={2} />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Line-up */}
      <section aria-labelledby="lineup-h" className="lg:sticky lg:top-24 self-start">
        <div className="flex items-baseline justify-between gap-4 mb-3">
          <h3 id="lineup-h" className="text-[15px] font-semibold">
            Your basket <span className="text-ink-3 font-normal">{value.length}/{MAX_LEGS}</span>
          </h3>
          {value.length > 0 && (
            <button type="button" onClick={() => onChange(evenSplit(value))} className="text-[13px] underline text-ink-2 hover:text-ink h-8">
              Split evenly
            </button>
          )}
        </div>

        {/* Allocation bar */}
        <div className="flex h-3 w-full bg-paper-2 border border-ink overflow-hidden" aria-hidden>
          {[...value]
            .sort((a, b) => b.weightBps - a.weightBps)
            .map((p, i) => (
              <span
                key={p.symbol}
                className="h-full border-r border-paper last:border-r-0 transition-[width] duration-300"
                style={{ width: `${Math.min(100, p.weightBps / 100)}%`, background: i % 2 ? "#44473f" : "#16181a" }}
              />
            ))}
        </div>
        <p className={`mt-2 text-[13px] tabular-nums ${sum === 10000 ? "text-gain" : sum > 10000 ? "text-loss" : "text-ink-2"}`}>
          {sum === 10000 ? "100% allocated" : sum > 10000 ? `${weight(sum - 10000)} over 100%` : `${weight(10000 - sum)} left to allocate`}
        </p>

        {value.length === 0 ? (
          <p className="mt-6 text-[14px] text-ink-2 leading-relaxed">
            Pick {MIN_LEGS} to {MAX_LEGS} stocks from the list. Weights start split evenly; adjust them so the basket adds up to 100%.
          </p>
        ) : (
          <ol className="mt-4 border-t border-rule">
            {/* Pick order, not weight order: re-sorting while a slider is dragged would move the row away from the pointer. */}
            {value.map((p, i) => (
                <li key={p.symbol} className="grid grid-cols-[20px_auto_1fr_auto_auto] items-center gap-x-3 gap-y-1.5 pt-2.5 pb-3 border-b border-rule">
                  <span className="text-[13px] text-ink-3 tabular-nums">{i + 1}</span>
                  <AssetLogo symbol={p.symbol} src={logoOf(p.symbol)} size={22} />
                  <span className="text-[15px] font-medium">{p.symbol}</span>
                  <span className="flex items-center">
                    <button type="button" aria-label={`Lower ${p.symbol} weight`} onClick={() => nudge(p.symbol, -500)} className="w-9 h-9 inline-flex items-center justify-center border border-rule hover:border-ink">
                      <Minus size={14} />
                    </button>
                    <label className="sr-only" htmlFor={`w-${p.symbol}`}>
                      {p.symbol} weight in percent
                    </label>
                    <input
                      id={`w-${p.symbol}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step={1}
                      value={p.weightBps / 100}
                      onChange={(e) => setWeight(p.symbol, Number(e.target.value))}
                      className="w-16 h-9 border-y border-rule bg-paper text-center text-[15px] tabular-nums focus:border-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button type="button" aria-label={`Raise ${p.symbol} weight`} onClick={() => nudge(p.symbol, 500)} className="w-9 h-9 inline-flex items-center justify-center border border-rule hover:border-ink">
                      <Plus size={14} />
                    </button>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${p.symbol}`}
                    onClick={() => onChange(evenSplit(value.filter((x) => x.symbol !== p.symbol)))}
                    className="w-9 h-9 inline-flex items-center justify-center text-ink-3 hover:text-ink"
                  >
                    <X size={16} />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={p.weightBps / 100}
                    onChange={(e) => setWeight(p.symbol, Number(e.target.value))}
                    aria-label={`${p.symbol} weight slider`}
                    aria-valuetext={`${p.weightBps / 100}%`}
                    className="weight-slider col-start-2 col-end-5 w-full"
                    style={{ ["--fill" as string]: `${p.weightBps / 100}%` }}
                  />
                </li>
              ))}
          </ol>
        )}
      </section>
    </div>
  );
}
