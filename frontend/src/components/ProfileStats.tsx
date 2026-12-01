"use client";

import { useMemo, useState } from "react";
import type { Duel, LeaderboardEntry } from "@/lib/api";
import { bps, sameAddr, usdc } from "@/lib/format";

/** Result fills, validated together (CVD + normal-vision separation); always paired with a text label. */
const FILL = { W: "#22703f", D: "#c99a2e", L: "#a8322a" } as const;
const NAME = { W: "Won", D: "Drew", L: "Lost" } as const;
type R = keyof typeof FILL;

interface Played {
  id: number;
  result: R;
  myBps: number;
  net: number;
  t: number;
}

/** This player's settled duels, oldest first, with their result and net USDC. */
export function playedDuels(duels: Duel[], player: string): Played[] {
  return duels
    .filter((d) => d.status === "SETTLED")
    .map((d) => {
      const white = sameAddr(d.creator, player);
      const result: R = d.isDraw ? "D" : sameAddr(d.winner, player) ? "W" : "L";
      const net = result === "W" ? d.potUsdc * (1 - d.feeBps / 10_000) - d.stakeUsdc : result === "L" ? -d.stakeUsdc : 0;
      return { id: d.id, result, myBps: (white ? d.creatorReturnBps : d.opponentReturnBps) ?? 0, net, t: d.endTime ?? d.createdAt };
    })
    .sort((a, b) => a.t - b.t);
}

const money = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${usdc(Math.abs(n))}`;

export default function ProfileStats({ stats, duels, player, players }: { stats: LeaderboardEntry; duels: Duel[]; player: string; players: number }) {
  const played = useMemo(() => playedDuels(duels, player), [duels, player]);
  const score = stats.wins + stats.draws / 2;
  const tiles: { k: string; v: string; tone?: "gain" | "loss"; sub?: string }[] = [
    { k: "Rank", v: `#${stats.rank}`, sub: `of ${players} player${players === 1 ? "" : "s"}` },
    { k: "Score", v: score % 1 ? score.toFixed(1) : String(score), sub: `${stats.wins} W · ${stats.draws} D · ${stats.losses} L` },
    { k: "Avg return", v: bps(stats.avgReturnBps), tone: stats.avgReturnBps > 0 ? "gain" : stats.avgReturnBps < 0 ? "loss" : undefined, sub: `best ${bps(stats.bestReturnBps)}` },
    { k: "Volume", v: usdc(stats.volumeUsdc, 0), sub: `${stats.duels} duel${stats.duels === 1 ? "" : "s"} settled` },
    { k: "Net", v: money(stats.pnlUsdc), tone: stats.pnlUsdc > 0 ? "gain" : stats.pnlUsdc < 0 ? "loss" : undefined, sub: "after stakes and fees" },
    { k: "Streak", v: stats.streak > 0 ? `${stats.streak} W` : stats.streak < 0 ? `${-stats.streak} L` : "—", sub: `best run ${stats.bestWinStreak} W` },
  ];

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 lg:grid-cols-3 gap-px bg-rule border border-ink">
        {tiles.map((t) => (
          <div key={t.k} className="p-5 sm:p-6 bg-paper">
            <dt className="text-[13px] text-ink-3">{t.k}</dt>
            <dd className={`mt-2 text-[30px] sm:text-[40px] font-bold leading-none tracking-[-0.02em] tabular-nums ${t.tone === "gain" ? "text-gain" : t.tone === "loss" ? "text-loss" : ""}`}>
              {t.v}
            </dd>
            {t.sub && <div className="mt-2 text-[13px] text-ink-2 tabular-nums">{t.sub}</div>}
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
        <section className="border border-ink bg-paper p-5 sm:p-6 flex flex-col" aria-labelledby="wdl-h">
          <h3 id="wdl-h" className="text-[16px] font-bold">Results</h3>
          <ResultDonut w={stats.wins} d={stats.draws} l={stats.losses} />
        </section>
        <section className="border border-ink bg-paper p-5 sm:p-6" aria-labelledby="net-h">
          <h3 id="net-h" className="text-[16px] font-bold">Net USDC, duel by duel</h3>
          <NetLine played={played} />
        </section>
      </div>
    </div>
  );
}

/** Donut of wins / draws / losses, with the win rate in the middle and a labelled legend. */
function ResultDonut({ w, d, l }: { w: number; d: number; l: number }) {
  const parts = ([["W", w], ["D", d], ["L", l]] as [R, number][]).filter(([, n]) => n > 0);
  const total = w + d + l;
  const [hover, setHover] = useState<R | null>(null);
  const R0 = 70;
  const R1 = 104;
  const C = 120;
  let a0 = -Math.PI / 2;
  const gap = parts.length > 1 ? 0.035 : 0;
  const arcs = parts.map(([k, n]) => {
    const sweep = (n / total) * Math.PI * 2;
    const s = a0 + gap / 2;
    const e = a0 + sweep - gap / 2;
    a0 += sweep;
    const large = e - s > Math.PI ? 1 : 0;
    const p = (r: number, a: number) => `${(C + r * Math.cos(a)).toFixed(2)},${(C + r * Math.sin(a)).toFixed(2)}`;
    // A single category is a full ring: draw it as two halves so the arc stays valid.
    const path =
      parts.length === 1
        ? `M${p(R1, -Math.PI / 2)} A${R1},${R1} 0 1 1 ${p(R1, Math.PI / 2)} A${R1},${R1} 0 1 1 ${p(R1, -Math.PI / 2)} M${p(R0, -Math.PI / 2)} A${R0},${R0} 0 1 0 ${p(R0, Math.PI / 2)} A${R0},${R0} 0 1 0 ${p(R0, -Math.PI / 2)} Z`
        : `M${p(R1, s)} A${R1},${R1} 0 ${large} 1 ${p(R1, e)} L${p(R0, e)} A${R0},${R0} 0 ${large} 0 ${p(R0, s)} Z`;
    return { k, n, path };
  });
  const decided = w + l;
  const winRate = decided ? Math.round((w / decided) * 100) : null;

  return (
    <div className="mt-4 flex-1 flex flex-col sm:flex-row items-center gap-6">
      <svg viewBox="0 0 240 240" className="w-[200px] h-[200px] shrink-0" role="img" aria-label={`${w} won, ${d} drawn, ${l} lost`}>
        {arcs.map((a) => (
          <path
            key={a.k}
            d={a.path}
            fill={FILL[a.k]}
            fillRule="evenodd"
            opacity={hover && hover !== a.k ? 0.35 : 1}
            className="transition-opacity cursor-default"
            onPointerEnter={() => setHover(a.k)}
            onPointerLeave={() => setHover(null)}
          >
            <title>{`${NAME[a.k]} ${a.n} of ${total}`}</title>
          </path>
        ))}
        <text x={C} y={C - 4} textAnchor="middle" fontSize="34" fontWeight="700" fill="#16181a" className="tabular-nums">
          {hover ? arcs.find((a) => a.k === hover)?.n : winRate == null ? "—" : `${winRate}%`}
        </text>
        <text x={C} y={C + 20} textAnchor="middle" fontSize="12" fill="#62645a">
          {hover ? NAME[hover].toLowerCase() : "win rate"}
        </text>
      </svg>
      <ul className="w-full flex flex-col gap-2.5">
        {(["W", "D", "L"] as R[]).map((k) => {
          const n = k === "W" ? w : k === "D" ? d : l;
          return (
            <li
              key={k}
              className="flex items-center gap-3 text-[15px] tabular-nums"
              onPointerEnter={() => n && setHover(k)}
              onPointerLeave={() => setHover(null)}
            >
              <span aria-hidden className="w-3.5 h-3.5 shrink-0" style={{ background: FILL[k] }} />
              <span className="font-medium">{NAME[k]}</span>
              <span className="ml-auto font-semibold">{n}</span>
              <span className="w-12 text-right text-ink-3">{total ? Math.round((n / total) * 100) : 0}%</span>
            </li>
          );
        })}
        <li className="pt-2 mt-1 border-t border-rule text-[13px] text-ink-3">Win rate counts decided duels only; draws refund both stakes.</li>
      </ul>
    </div>
  );
}

/** Cumulative net USDC across settled duels, with a hover readout per duel. */
function NetLine({ played }: { played: Played[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!played.length) return <p className="mt-6 text-[14px] text-ink-2">Your net result appears here after your first settled duel.</p>;

  let run = 0;
  const pts = played.map((p) => ({ ...p, cum: (run += p.net) }));
  const W = 560;
  const H = 230;
  const PAD = { l: 52, r: 16, t: 16, b: 34 };
  const vals = [0, ...pts.map((p) => p.cum)];
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const span = Math.max(1, max - min);
  const lo = min - span * 0.15;
  const hi = max + span * 0.15;
  const x = (i: number) => PAD.l + (pts.length === 1 ? (W - PAD.l - PAD.r) / 2 : (i / (pts.length - 1)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.cum).toFixed(1)}`).join(" ");
  const ticks = [hi - (hi - lo) * 0.1, 0, lo + (hi - lo) * 0.1].filter((v, i, a) => a.findIndex((u) => Math.abs(u - v) < span * 0.12) === i);
  const h = hover != null ? pts[hover] : pts[pts.length - 1];

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[14px] tabular-nums min-h-[24px]">
        <span className="font-semibold">Duel #{h.id}</span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="w-2.5 h-2.5" style={{ background: FILL[h.result] }} />
          {NAME[h.result]}
        </span>
        <span className="text-ink-2">your index {bps(h.myBps)}</span>
        <span className="text-ink-2">this duel {money(h.net)}</span>
        <span className="ml-auto font-semibold">total {money(h.cum)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto mt-2" onPointerLeave={() => setHover(null)} role="img" aria-label={`Net ${money(pts[pts.length - 1].cum)} after ${pts.length} duels`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={Math.abs(v) < 1e-9 ? "#16181a" : "#d7ddd5"} strokeWidth="1" />
            <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#62645a" className="tabular-nums">
              {Math.abs(v) < 1e-9 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`}
            </text>
          </g>
        ))}
        <path d={line} fill="none" stroke="#16181a" strokeWidth="2" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <g key={p.id}>
            {/* generous hit target per duel */}
            <rect
              x={x(i) - Math.max(12, (W - PAD.l - PAD.r) / Math.max(1, pts.length - 1) / 2)}
              y={PAD.t}
              width={Math.max(24, (W - PAD.l - PAD.r) / Math.max(1, pts.length - 1))}
              height={H - PAD.t - PAD.b}
              fill="transparent"
              onPointerEnter={() => setHover(i)}
            />
            {hover === i && <line x1={x(i)} x2={x(i)} y1={PAD.t} y2={H - PAD.b} stroke="#62645a" strokeWidth="1" />}
            <circle cx={x(i)} cy={y(p.cum)} r={hover === i ? 6.5 : 5} fill={FILL[p.result]} stroke="#f3f5f1" strokeWidth="2" pointerEvents="none" />
            <text x={x(i)} y={H - 12} textAnchor="middle" fontSize="11" fill="#62645a" pointerEvents="none">
              #{p.id}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
