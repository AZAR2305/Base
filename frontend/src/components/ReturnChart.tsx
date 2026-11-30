"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { HistoryPoint } from "@/lib/api";
import { bps, timeOf } from "@/lib/format";
import { PlayerMark } from "./ui";

const W = 760;
const H = 280;
const PAD = { l: 4, r: 4, t: 24, b: 28 };

/** White solid, Black dashed: the two sides differ by line style, not by a reserved state colour. */
export default function ReturnChart({ points }: { points: HistoryPoint[] }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Keep axis text at a fixed 11px on screen however wide the SVG renders.
  const [fs, setFs] = useState(11);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFs((11 * W) / Math.max(1, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [points.length]);

  const geo = useMemo(() => {
    if (points.length < 2) return null;
    const t0 = points[0].t;
    const t1 = points[points.length - 1].t;
    const vals = points.flatMap((p) => [p.creatorReturnBps, p.opponentReturnBps]);
    const max = Math.max(10, ...vals);
    const min = Math.min(-10, ...vals);
    const span = max - min;
    const lo = min - span * 0.12;
    const hi = max + span * 0.12;
    const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    const path = (k: "creatorReturnBps" | "opponentReturnBps") =>
      points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
    const ticks = [hi, (hi + lo) / 2, lo].map((v) => Math.round(v));
    return { x, y, white: path("creatorReturnBps"), black: path("opponentReturnBps"), ticks, t0, t1 };
  }, [points]);

  if (!geo) {
    return (
      <div className="h-[200px] border border-dashed border-rule flex items-center justify-center text-[14px] text-ink-2 px-6 text-center">
        The return chart starts when Black joins and the clock begins.
      </div>
    );
  }

  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    let bestD = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(geo.x(p.t) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setHover(best);
  };

  const hp = hover != null ? points[hover] : points[points.length - 1];

  return (
    <figure className="m-0">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 mb-3 text-[13px] tabular-nums">
        <span className="inline-flex items-center gap-2">
          <svg width="22" height="6" aria-hidden><line x1="0" y1="3" x2="22" y2="3" stroke="#16181a" strokeWidth="2.5" /></svg>
          <PlayerMark side="white" size={9} /> White {bps(hp.creatorReturnBps)}
        </span>
        <span className="inline-flex items-center gap-2">
          <svg width="22" height="6" aria-hidden><line x1="0" y1="3" x2="22" y2="3" stroke="#16181a" strokeWidth="2" strokeDasharray="4 3" /></svg>
          <PlayerMark side="black" size={9} /> Black {bps(hp.opponentReturnBps)}
        </span>
        <span className="text-ink-3 ml-auto">
          {timeOf(hp.t)}
          {hp.stale ? " · feeds stale" : ""}
        </span>
      </div>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto touch-none"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Return over time. Latest: White ${bps(points[points.length - 1].creatorReturnBps)}, Black ${bps(points[points.length - 1].opponentReturnBps)}.`}
      >
        {geo.ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={geo.y(v)} y2={geo.y(v)} stroke="#c3cbc0" strokeWidth="1" />
            <text x={PAD.l} y={geo.y(v) - 5} textAnchor="start" fontSize={fs} fill="#62645a" className="tabular-nums">
              {bps(v, 1)}
            </text>
          </g>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={geo.y(0)} y2={geo.y(0)} stroke="#16181a" strokeWidth="1" />
        <text x={PAD.l} y={H - 8} fontSize={fs} fill="#62645a">{timeOf(geo.t0)}</text>
        <text x={W - PAD.r} y={H - 8} fontSize={fs} fill="#62645a" textAnchor="end">{timeOf(geo.t1)}</text>
        <path d={geo.black} fill="none" stroke="#16181a" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" />
        <path d={geo.white} fill="none" stroke="#16181a" strokeWidth="2.5" strokeLinejoin="round" />
        {hover != null && (
          <g>
            <line x1={geo.x(hp.t)} x2={geo.x(hp.t)} y1={PAD.t} y2={H - PAD.b} stroke="#62645a" strokeWidth="1" />
            <rect x={geo.x(hp.t) - 4} y={geo.y(hp.creatorReturnBps) - 4} width="8" height="8" fill="#f3f5f1" stroke="#16181a" strokeWidth="1.5" />
            <rect x={geo.x(hp.t) - 4} y={geo.y(hp.opponentReturnBps) - 4} width="8" height="8" fill="#16181a" />
          </g>
        )}
      </svg>
    </figure>
  );
}
