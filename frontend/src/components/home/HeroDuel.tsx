"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Duel } from "@/lib/api";
import { useAssets, useDuels, useHistory, usePrices } from "@/lib/hooks";
import { marketCopy, useLiveDuel } from "@/lib/live";
import { bps, clock, lineup, usd, usdc, weight } from "@/lib/format";
import { AssetLogo } from "../AssetLogo";
import { PlayerMark, useNow } from "../ui";

type Leg = { symbol: string; weightBps: number; moveBps: number | null };
type Point = { t: number; w: number; b: number };

/** Example baskets when no duel is on the clock. Real tickers, real prices. */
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
const WINDOW_MIN = 60;
const TAPE = ["AAPLc", "MSFTc", "NVDAc", "GOOGLc", "AMZNc", "METAc", "TSLAc", "MSTRc"];

// Reserved state colours, lifted for the dark scoreboard so they keep contrast.
const GAIN_ON_DARK = "#7fd8a2";
const LOSS_ON_DARK = "#ff9585";

const priceAt = (candles: { t: number; p: number }[] | undefined, t: number) => {
  if (!candles?.length) return undefined;
  let p = candles[0].p;
  for (const c of candles) {
    if (c.t <= t) p = c.p;
    else break;
  }
  return p;
};

const weightedMove = (legs: Leg[]) =>
  legs.some((l) => l.moveBps == null) ? null : Math.round(legs.reduce((a, l) => a + (l.weightBps / 10_000) * l.moveBps!, 0));

export default function HeroDuel() {
  const active = useDuels("active", 1);
  const duel: Duel | undefined = active.data?.duels?.[0];
  const assets = useAssets();
  const prices = usePrices();
  const logo = (s: string) => assets.data?.find((a) => a.symbol === s)?.logoUrl;
  const nav = (s: string) => prices.data?.assets.find((a) => a.symbol === s)?.price;

  // A live duel: the backend's market view of it, ticking every second.
  const duelLive = useLiveDuel(duel?.id ?? 0, !!duel, duel?.endTime);
  const tape = useHistory(duel?.id ?? 0, 1_000, !!duel);

  // Sample: the last hour of real minute prices, then live ticks on top.
  const sampleSymbols = useMemo(() => [...SAMPLE_WHITE, ...SAMPLE_BLACK].map((l) => l.symbol), []);
  const series = useQuery({
    queryKey: ["hero-series"],
    queryFn: () => api.quotesSeries(sampleSymbols, WINDOW_MIN),
    enabled: !duel,
    refetchInterval: 30_000,
  });
  const quotes = useQuery({
    queryKey: ["hero-quotes"],
    queryFn: () => api.quotes([...new Set([...sampleSymbols, ...TAPE])]),
    refetchInterval: 2_000,
  });

  const view = useMemo(() => {
    if (duel) {
      const v = duelLive.live;
      const legsOf = (src: Duel["creatorIndex"], ll?: { symbol: string; moveBps: number | null }[]) =>
        lineup(src).map((l) => ({ symbol: l.symbol, weightBps: l.weightBps, moveBps: ll?.find((x) => x.symbol === l.symbol)?.moveBps ?? null }));
      return {
        white: legsOf(duel.creatorIndex, v?.legs?.creator),
        black: legsOf(duel.opponentIndex, v?.legs?.opponent),
        wRet: v?.creatorReturnBps ?? duel.live?.creatorReturnBps ?? null,
        bRet: v?.opponentReturnBps ?? duel.live?.opponentReturnBps ?? null,
        points: (duel && tape.data?.duelId === duel.id ? tape.data.points : []).map((p) => ({ t: p.t, w: p.creatorReturnBps, b: p.opponentReturnBps })),
        marketState: v?.marketState,
        from: (duel.startTime ?? 0) * 1000,
      };
    }

    const s = series.data?.series ?? {};
    const live = quotes.data?.quotes ?? {};
    const hasSeries = sampleSymbols.every((sym) => s[sym]?.length);
    // Baseline: price at the start of the window (or the last onchain price when the market is closed).
    const base = (sym: string) => (hasSeries ? s[sym][0].p : nav(sym));
    const now = (sym: string) => live[sym]?.price ?? s[sym]?.[s[sym].length - 1]?.p;
    const legsOf = (legs: typeof SAMPLE_WHITE): Leg[] =>
      legs.map((l) => {
        const b0 = base(l.symbol);
        const p = now(l.symbol);
        return { ...l, moveBps: b0 && p ? Math.round((p / b0 - 1) * 10_000) : null };
      });
    const white = legsOf(SAMPLE_WHITE);
    const black = legsOf(SAMPLE_BLACK);

    const points: Point[] = [];
    if (hasSeries) {
      const times = [...new Set(sampleSymbols.flatMap((sym) => s[sym].map((c) => c.t)))].sort((a, b) => a - b);
      const ret = (legs: typeof SAMPLE_WHITE, t: number) =>
        Math.round(legs.reduce((a, l) => a + (l.weightBps / 10_000) * ((priceAt(s[l.symbol], t)! / base(l.symbol)! - 1) * 10_000), 0));
      for (const t of times) points.push({ t, w: ret(SAMPLE_WHITE, t), b: ret(SAMPLE_BLACK, t) });
      const wNow = weightedMove(white);
      const bNow = weightedMove(black);
      if (wNow != null && bNow != null) points.push({ t: Date.now(), w: wNow, b: bNow });
    }
    return {
      white,
      black,
      wRet: weightedMove(white),
      bRet: weightedMove(black),
      points,
      marketState: series.data?.marketState ?? quotes.data?.marketState,
      from: series.data?.from ?? Date.now() - WINDOW_MIN * 60_000,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duel, duelLive.live, tape.data, series.data, quotes.data, prices.data, sampleSymbols]);

  const now = useNow();
  const stake = duel?.stakeUsdc ?? SAMPLE_STAKE;
  const feeBps = duel?.feeBps ?? 200;
  const winnerTakes = stake * 2 * (1 - feeBps / 10_000);
  const { wRet, bRet } = view;
  const leader = wRet == null || bRet == null ? null : wRet > bRet ? "white" : bRet > wRet ? "black" : "tie";
  const margin = wRet != null && bRet != null ? Math.abs(wRet - bRet) : null;

  return (
    <div
      className="border border-ink bg-paper shadow-[0_32px_64px_-32px_rgba(22,24,26,0.45)]"
      aria-label={duel ? `Live duel ${duel.id}` : "Sample duel replaying the last hour of real market prices"}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 h-11 border-b border-rule">
        {duel ? (
          <Link href={`/duels/${duel.id}`} className="text-[13px] font-semibold text-ink no-underline hover:underline">
            Duel #{duel.id} · live
          </Link>
        ) : (
          <span className="text-[13px] font-semibold">Sample duel · last {WINDOW_MIN} min</span>
        )}
        <span className="inline-flex items-center gap-2 text-[12px] text-ink-2 min-w-0 truncate">
          <span aria-hidden className="w-1.5 h-1.5 bg-ink tick shrink-0" />
          {duel?.endTime ? `Bell in ${clock(duel.endTime * 1000 - now)}` : view.marketState ? marketCopy[view.marketState] : "Loading prices"}
        </span>
      </div>

      <Tape symbols={TAPE} quotes={quotes.data?.quotes} nav={nav} />

      {/* Scoreboard */}
      <div className="bg-clock text-paper px-4 sm:px-5 pt-4 pb-3">
        <div className="flex items-end justify-between gap-3">
          <Score side="white" ret={wRet} lead={leader === "white"} />
          <div className="pb-1 text-center">
            <div className="text-[11px] text-[#9da39a] uppercase tracking-[0.08em]">{leader === "tie" ? "Level" : "Lead"}</div>
            <div className="font-mono text-[13px] tabular-nums">{margin == null ? "—" : `${(margin / 100).toFixed(2)} pts`}</div>
          </div>
          <Score side="black" ret={bRet} lead={leader === "black"} align="right" />
        </div>
        <Race points={view.points} from={view.from} />
      </div>

      {/* Baskets */}
      <div className="grid grid-cols-2 divide-x divide-rule">
        <Basket legs={view.white} logo={logo} />
        <Basket legs={view.black} logo={logo} />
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

function Score({ side, ret, lead, align = "left" }: { side: "white" | "black"; ret: number | null; lead: boolean; align?: "left" | "right" }) {
  const color = ret == null || ret === 0 ? "#f3f5f1" : ret > 0 ? GAIN_ON_DARK : LOSS_ON_DARK;
  return (
    <div className={`flex flex-col gap-1 min-w-0 ${align === "right" ? "items-end" : ""}`}>
      <span className="inline-flex items-center gap-1.5 text-[12px] text-[#c8ccc4]">
        <span className="inline-block w-2.5 h-2.5 border border-paper" style={{ background: side === "white" ? "#f3f5f1" : "#1b1d1f" }} aria-hidden />
        {side === "white" ? "White" : "Black"}
        {lead && <span className="ml-1 px-1.5 py-px text-[10px] font-semibold uppercase tracking-[0.06em] bg-paper text-ink">leads</span>}
      </span>
      <span className="font-mono font-semibold text-[28px] sm:text-[40px] leading-none tracking-[-0.04em] tabular-nums transition-colors duration-500" style={{ color }}>
        {bps(ret)}
      </span>
    </div>
  );
}

/** The race: White solid, Black dashed, the gap between them shaded, live dots at the ends. */
function Race({ points, from }: { points: Point[]; from: number }) {
  const W = 480;
  const H = 150;
  const PAD = { t: 10, b: 18, r: 56 };
  if (points.length < 2) {
    return (
      <div className="h-[150px] mt-3 flex items-center justify-center text-[12px] text-[#9da39a]">
        Loading the race from live prices…
      </div>
    );
  }
  const vals = points.flatMap((p) => [p.w, p.b, 0]);
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const span = Math.max(8, max - min);
  const lo = min - span * 0.12;
  const hi = max + span * 0.12;
  const t0 = Math.min(from, points[0].t);
  const t1 = points[points.length - 1].t;
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const line = (k: "w" | "b") => points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
  const gap =
    points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.w).toFixed(1)}`).join(" ") +
    " " +
    [...points].reverse().map((p) => `L${x(p.t).toFixed(1)},${y(p.b).toFixed(1)}`).join(" ") +
    " Z";
  const last = points[points.length - 1];
  const ticks = [hi - (hi - lo) * 0.1, (hi + lo) / 2, lo + (hi - lo) * 0.1];
  const minutesAgo = Math.round((t1 - t0) / 60_000);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="race-reveal w-full h-[150px] mt-3 overflow-visible" role="img" aria-label={`White ${bps(last.w)}, Black ${bps(last.b)}`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1="0" x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="#2f3336" strokeWidth="1" />
        </g>
      ))}
      {lo < 0 && hi > 0 && <line x1="0" x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="#5b6058" strokeWidth="1" strokeDasharray="2 3" />}
      <path d={gap} fill="#f3f5f1" opacity="0.07" />
      <path d={line("b")} fill="none" stroke="#8d938a" strokeWidth="1.75" strokeDasharray="5 4" strokeLinejoin="round" />
      <path d={line("w")} fill="none" stroke="#f3f5f1" strokeWidth="2.25" strokeLinejoin="round" />
      {/* live ends */}
      {(["w", "b"] as const).map((k) => (
        <g key={k}>
          <circle cx={x(last.t)} cy={y(last[k])} r="7" fill={k === "w" ? "#f3f5f1" : "#8d938a"} opacity="0.25" className="race-pulse" />
          <rect x={x(last.t) - 3.5} y={y(last[k]) - 3.5} width="7" height="7" fill={k === "w" ? "#f3f5f1" : "#1b1d1f"} stroke="#f3f5f1" strokeWidth="1.25" />
          <text x={x(last.t) + 9} y={y(last[k]) + 4} fontSize="11" fill={k === "w" ? "#f3f5f1" : "#a8ada4"} fontFamily="var(--font-martian), monospace">
            {bps(last[k])}
          </text>
        </g>
      ))}
      <text x="0" y={H - 3} fontSize="10" fill="#7c8279">
        {minutesAgo > 0 ? `${minutesAgo} min ago` : "start"}
      </text>
      <text x={W - PAD.r} y={H - 3} fontSize="10" fill="#7c8279" textAnchor="end">
        now
      </text>
    </svg>
  );
}

/** Each stock's push on its basket: weight × move, as a bar out from the centre line. */
function Basket({ legs, logo }: { legs: Leg[]; logo: (s: string) => string | undefined }) {
  const max = Math.max(5, ...legs.map((l) => Math.abs(((l.moveBps ?? 0) * l.weightBps) / 10_000)));
  return (
    <ol className="px-4 sm:px-5 py-3.5 flex flex-col gap-3">
      {legs.map((l) => {
        const contrib = l.moveBps == null ? null : (l.moveBps * l.weightBps) / 10_000;
        const pct = contrib == null ? 0 : (Math.abs(contrib) / max) * 50;
        const up = (contrib ?? 0) >= 0;
        return (
          <li key={l.symbol} className="grid grid-cols-[auto_1fr_auto] items-center gap-2.5 text-[13px] tabular-nums">
            <AssetLogo symbol={l.symbol} src={logo(l.symbol)} size={24} />
            <span className="min-w-0">
              <span className="flex items-baseline gap-1.5">
                <span className="font-semibold leading-tight">{l.symbol.replace(/c$/, "")}</span>
                <span className="text-[11px] text-ink-3">{weight(l.weightBps)}</span>
              </span>
              <span className="relative block h-1.5 mt-1.5 bg-paper-2" aria-hidden>
                <span className="absolute inset-y-0 left-1/2 w-px bg-ink-3" />
                <span
                  className={`absolute inset-y-0 transition-all duration-700 ease-out ${up ? "bg-gain" : "bg-loss"}`}
                  style={up ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${pct}%` }}
                />
              </span>
            </span>
            <span className={`text-right ${l.moveBps == null || l.moveBps === 0 ? "text-ink-2" : l.moveBps > 0 ? "text-gain" : "text-loss"}`}>
              {bps(l.moveBps)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Live prices for the listed stocks, moving across under the header. Pauses on hover. */
function Tape({
  symbols,
  quotes,
  nav,
}: {
  symbols: string[];
  quotes?: Record<string, { price: number }>;
  nav: (s: string) => number | undefined;
}) {
  const items = symbols.map((s) => {
    const p = quotes?.[s]?.price;
    const b = nav(s);
    return { s, p, mv: p && b ? Math.round((p / b - 1) * 10_000) : null };
  });
  const row = (key: string) => (
    <span key={key} className="inline-flex items-center gap-6 pr-6" aria-hidden={key === "b"}>
      {items.map((it) => (
        <span key={it.s} className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="font-semibold">{it.s.replace(/c$/, "")}</span>
          <span className="text-ink-2">{it.p ? usd(it.p) : "—"}</span>
          <span className={it.mv == null || it.mv === 0 ? "text-ink-3" : it.mv > 0 ? "text-gain" : "text-loss"}>{bps(it.mv)}</span>
        </span>
      ))}
    </span>
  );
  return (
    <div className="tape relative overflow-hidden border-b border-rule h-8 flex items-center text-[12px] tabular-nums bg-ground">
      <div className="tape-track inline-flex">
        {row("a")}
        {row("b")}
      </div>
    </div>
  );
}
