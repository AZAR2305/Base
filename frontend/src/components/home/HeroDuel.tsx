"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Duel } from "@/lib/api";
import { useAssets, useDuels, usePrices } from "@/lib/hooks";
import { marketCopy } from "@/lib/live";
import { bps, clock, lineup, usdc, weight } from "@/lib/format";
import { AssetLogo } from "../AssetLogo";
import { PlayerMark, useNow } from "../ui";

type Leg = { symbol: string; weightBps: number; moveBps: number | null };
type Side = { legs: Leg[]; ret: number | null; player: string | null };

/** Two example baskets for the preview when no duel is on the clock. Real tickers, real prices. */
const SAMPLE_WHITE = [
  { symbol: "NVDAc", weightBps: 4000 },
  { symbol: "TSLAc", weightBps: 3500 },
  { symbol: "METAc", weightBps: 2500 },
];
const SAMPLE_BLACK = [
  { symbol: "AAPLc", weightBps: 4000 },
  { symbol: "MSFTc", weightBps: 3500 },
  { symbol: "GOOGLc", weightBps: 2500 },
];
const SAMPLE_STAKE = 5;

const weighted = (legs: Leg[]) =>
  legs.some((l) => l.moveBps == null) ? null : Math.round(legs.reduce((a, l) => a + (l.weightBps / 10_000) * l.moveBps!, 0));

/** The race since the card opened, one point per refresh. */
function useRace(white: number | null, black: number | null, key: string) {
  const [pts, setPts] = useState<{ w: number; b: number }[]>([]);
  const last = useRef(key);
  useEffect(() => {
    if (last.current !== key) {
      last.current = key;
      setPts([]);
    }
    if (white == null || black == null) return;
    setPts((p) => [...p, { w: white, b: black }].slice(-90));
  }, [white, black, key]);
  return pts;
}

export default function HeroDuel() {
  const active = useDuels("active", 1);
  const duel: Duel | undefined = active.data?.duels?.[0];
  const assets = useAssets();
  const prices = usePrices();
  const logo = (s: string) => assets.data?.find((a) => a.symbol === s)?.logoUrl;

  // A live duel: the backend's market view of it, every second.
  const live = useQuery({
    queryKey: ["hero-live", duel?.id],
    queryFn: () => api.live(duel!.id),
    enabled: !!duel,
    refetchInterval: 1_000,
  });

  // No duel on the clock: two sample baskets priced from live market quotes vs the last onchain price.
  const sampleSymbols = useMemo(() => [...SAMPLE_WHITE, ...SAMPLE_BLACK].map((l) => l.symbol), []);
  const quotes = useQuery({
    queryKey: ["hero-quotes"],
    queryFn: () => api.quotes(sampleSymbols),
    enabled: !duel,
    refetchInterval: 2_000,
  });

  const { white, black, sample, marketState } = useMemo(() => {
    if (duel) {
      const v = live.data;
      const legsOf = (src: Duel["creatorIndex"], liveLegs?: { symbol: string; moveBps: number | null }[]) =>
        lineup(src).map((l) => ({ symbol: l.symbol, weightBps: l.weightBps, moveBps: liveLegs?.find((x) => x.symbol === l.symbol)?.moveBps ?? null }));
      return {
        white: { legs: legsOf(duel.creatorIndex, v?.legs?.creator), ret: v?.creatorReturnBps ?? duel.live?.creatorReturnBps ?? null, player: duel.creator },
        black: { legs: legsOf(duel.opponentIndex, v?.legs?.opponent), ret: v?.opponentReturnBps ?? duel.live?.opponentReturnBps ?? null, player: duel.opponent },
        sample: false,
        marketState: v?.marketState,
      };
    }
    const nav = (s: string) => prices.data?.assets.find((a) => a.symbol === s)?.price;
    const mk = (legs: { symbol: string; weightBps: number }[]): Side => {
      const l = legs.map((x) => {
        const q = quotes.data?.quotes[x.symbol]?.price;
        const base = nav(x.symbol);
        return { ...x, moveBps: q && base ? Math.round((q / base - 1) * 10_000) : null };
      });
      return { legs: l, ret: weighted(l), player: null };
    };
    return { white: mk(SAMPLE_WHITE), black: mk(SAMPLE_BLACK), sample: true, marketState: quotes.data?.marketState };
  }, [duel, live.data, quotes.data, prices.data]);

  const race = useRace(white.ret, black.ret, duel ? `duel-${duel.id}` : "sample");
  const now = useNow();
  const stake = duel?.stakeUsdc ?? SAMPLE_STAKE;
  const feeBps = duel?.feeBps ?? 200;
  const winnerTakes = stake * 2 * (1 - feeBps / 10_000);
  const leader = white.ret == null || black.ret == null ? null : white.ret > black.ret ? "white" : black.ret > white.ret ? "black" : "tie";

  return (
    <div className="border border-ink bg-paper shadow-[0_24px_48px_-24px_rgba(22,24,26,0.35)]" aria-label={sample ? "Sample duel on live market prices" : `Live duel ${duel?.id}`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 h-12 border-b border-rule">
        {sample ? (
          <span className="text-[13px] font-semibold">Sample duel</span>
        ) : (
          <Link href={`/duels/${duel!.id}`} className="text-[13px] font-semibold text-ink no-underline hover:underline">
            Duel #{duel!.id}
          </Link>
        )}
        <span className="inline-flex items-center gap-2 text-[12px] text-ink-2 min-w-0 truncate">
          <span aria-hidden className="w-1.5 h-1.5 bg-ink tick shrink-0" />
          {sample ? `Live prices · ${marketState ? marketCopy[marketState] : "loading"}` : duel?.endTime ? `${clock(duel.endTime * 1000 - now)} left` : "On the clock"}
        </span>
      </div>

      {/* Tug of war */}
      <div className="px-4 sm:px-5 pt-5">
        <div className="flex items-end justify-between">
          <ReturnBlock side="white" ret={white.ret} lead={leader === "white"} />
          <span className="text-[12px] text-ink-3 pb-1.5">vs</span>
          <ReturnBlock side="black" ret={black.ret} lead={leader === "black"} align="right" />
        </div>
        <TugBar w={white.ret} b={black.ret} />
      </div>

      {/* Baskets */}
      <div className="grid grid-cols-2 divide-x divide-rule mt-5 border-t border-rule">
        <Basket legs={white.legs} logo={logo} />
        <Basket legs={black.legs} logo={logo} />
      </div>

      {/* Race */}
      <div className="px-4 sm:px-5 py-4 border-t border-rule">
        <RaceLine pts={race} />
      </div>

      {/* Pot */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 sm:px-5 py-3 border-t border-ink bg-ground text-[13px] tabular-nums">
        <span className="text-ink-2">
          {usdc(stake, 0)} each · pot {usdc(stake * 2, 0)}
        </span>
        <span className="font-semibold">Winner takes {usdc(winnerTakes)}</span>
      </div>
    </div>
  );
}

function ReturnBlock({ side, ret, lead, align = "left" }: { side: "white" | "black"; ret: number | null; lead: boolean; align?: "left" | "right" }) {
  const tone = ret == null || ret === 0 ? "text-ink-2" : ret > 0 ? "text-gain" : "text-loss";
  return (
    <div className={`flex flex-col gap-1 ${align === "right" ? "items-end" : ""}`}>
      <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-2">
        <PlayerMark side={side} size={9} />
        {side === "white" ? "White" : "Black"}
        {lead && <span className="ml-1 font-semibold text-ink">leads</span>}
      </span>
      <span className={`font-mono font-semibold text-[26px] sm:text-[38px] leading-none tracking-[-0.04em] tabular-nums ${tone}`}>{bps(ret)}</span>
    </div>
  );
}

/** One bar, split at the centre: the leader pushes the split toward the other side. */
function TugBar({ w, b }: { w: number | null; b: number | null }) {
  const diff = w == null || b == null ? 0 : w - b;
  // ±100 bps of separation moves the split all the way to the 15% / 85% stops.
  const split = 50 + Math.max(-35, Math.min(35, (diff / 100) * 35));
  return (
    <div className="relative mt-4 h-2.5 border border-ink overflow-hidden" aria-hidden>
      <div className="absolute inset-y-0 left-0 bg-paper transition-[width] duration-700 ease-out" style={{ width: `${split}%` }} />
      <div className="absolute inset-y-0 right-0 bg-ink transition-[width] duration-700 ease-out" style={{ width: `${100 - split}%` }} />
      <div className="absolute inset-y-0 left-1/2 w-px bg-loss/70" />
    </div>
  );
}

function Basket({ legs, logo }: { legs: Leg[]; logo: (s: string) => string | undefined }) {
  return (
    <ol className="px-4 sm:px-5 py-3 flex flex-col gap-2.5">
      {legs.map((l) => (
        <li key={l.symbol} className="grid grid-cols-[auto_1fr_auto] items-center gap-2 text-[13px] tabular-nums">
          <AssetLogo symbol={l.symbol} src={logo(l.symbol)} size={22} />
          <span className="min-w-0">
            <span className="block font-semibold leading-tight">{l.symbol.replace(/c$/, "")}</span>
            <span className="block h-1 mt-1 bg-rule">
              <span className="block h-full bg-ink" style={{ width: `${l.weightBps / 100}%` }} />
            </span>
          </span>
          <span className="text-right leading-tight">
            <span className="block text-[12px] text-ink-3">{weight(l.weightBps)}</span>
            <span className={l.moveBps == null || l.moveBps === 0 ? "text-ink-2" : l.moveBps > 0 ? "text-gain" : "text-loss"}>{bps(l.moveBps)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** White solid, Black dashed, drawn from the refreshes since the card opened. */
function RaceLine({ pts }: { pts: { w: number; b: number }[] }) {
  const W = 400;
  const H = 64;
  if (pts.length < 2)
    return <div className="h-16 flex items-center text-[12px] text-ink-3">The race line draws as prices tick in…</div>;
  const vals = pts.flatMap((p) => [p.w, p.b]);
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const pad = Math.max(2, (max - min) * 0.15);
  const lo = min - pad;
  const hi = max + pad;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const path = (k: "w" | "b") => pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-16" preserveAspectRatio="none" aria-hidden>
      {lo < 0 && hi > 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="#c3cbc0" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      <path d={path("b")} fill="none" stroke="#16181a" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      <path d={path("w")} fill="none" stroke="#16181a" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
