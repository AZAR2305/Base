"use client";

import type { ClockSide, ClockState } from "@/lib/clock";
import { bps, clock, weight } from "@/lib/format";
import { PlayerMark, useNow } from "./ui";

/** Score each side earned: 1 / 0 / ½, from the result notation (written from White's side). */
export function sideScore(state: ClockState, side: "white" | "black"): "1" | "0" | "½" | null {
  if (!state.result) return null;
  if (state.result.startsWith("½")) return "½";
  const whiteWon = state.result.startsWith("1");
  return (side === "white") === whiteWon ? "1" : "0";
}

/** The fallen flag on a loser's face: a drooped pennant on its pin. Authored SVG, not a glyph. */
export function FlagDown({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden className="shrink-0">
      <circle cx="4" cy="4" r="2" fill="currentColor" />
      <path d="M4 4 L4 15" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4.8 6 L11 15 L4.8 13 Z" fill="var(--loss)" />
    </svg>
  );
}

/** The flat chess clock: two LCD faces in a black housing. Used on duel pages and as the 3D fallback. */
export default function ClockFaces({ state, compact = false }: { state: ClockState; compact?: boolean }) {
  const now = useNow();
  const left = state.endsAt ? clock(state.endsAt * 1000 - now) : null;
  const flagDown = state.endsAt != null && state.endsAt * 1000 <= now;
  return (
    <div className="bg-clock p-3 sm:p-4 text-lcd-ink" role="group" aria-label="Duel clock">
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Face side={state.white} timeLeft={left} state={state} compact={compact} />
        <Face side={state.black} timeLeft={left} state={state} compact={compact} />
      </div>
      <div className="mt-3 flex items-center justify-between text-[11px] text-[#9da39a] font-mono">
        <span>{state.sample ? "Sample duel" : state.duelId != null ? `Duel #${state.duelId}` : ""}</span>
        <span>
          {state.result
            ? "Final"
            : flagDown
              ? "Flag down: ready to settle"
              : state.status === "OPEN"
                ? "Waiting for Black"
                : state.leader === "white"
                  ? "White leads"
                  : state.leader === "black"
                    ? "Black leads"
                    : "Level"}
        </span>
      </div>
    </div>
  );
}

function Face({ side, timeLeft, state, compact }: { side: ClockSide; timeLeft: string | null; state: ClockState; compact: boolean }) {
  const waiting = side.side === "black" && state.status === "OPEN";
  const score = sideScore(state, side.side);
  const lit = score ? score !== "0" : state.leader === side.side;
  const draw = score === "½";
  return (
    <div
      className={`relative flex flex-col justify-between p-3 sm:p-4 min-h-[132px] ${compact ? "" : "sm:min-h-[168px]"} transition-[filter] duration-300`}
      style={{
        background: draw ? "var(--draw-tint)" : "var(--lcd)",
        boxShadow: "inset 0 2px 6px rgba(0,0,0,0.35)",
        filter: lit ? "none" : "saturate(0.6) brightness(0.84)",
      }}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
        <span className="inline-flex items-center gap-1.5">
          <PlayerMark side={side.side} size={9} />
          {side.side === "white" ? "WHITE" : "BLACK"}
        </span>
        {score ? (
          <span className={`inline-flex items-center gap-1.5 text-[15px] font-semibold ${draw ? "text-draw" : ""}`}>
            {score === "0" && <FlagDown size={16} />}
            {score}
          </span>
        ) : (
          lit && <span className="font-semibold">AHEAD</span>
        )}
      </div>
      <div className={`font-mono font-semibold tracking-[-0.04em] tabular-nums leading-none ${compact ? "text-[26px]" : "text-[30px] sm:text-[40px]"}`}>
        {waiting ? "—" : bps(side.returnBps)}
      </div>
      <div className="flex items-end justify-between gap-2 text-[11px] font-mono">
        <span className="truncate">
          {waiting
            ? "Seat open"
            : side.legs
                .slice(0, 3)
                .map((l) => (l.weightBps < 0 ? l.symbol.replace(/c$/, "") : `${l.symbol.replace(/c$/, "")} ${weight(l.weightBps)}`))
                .join(" · ")}
          {!waiting && side.legs.length > 3 ? ` +${side.legs.length - 3}` : ""}
        </span>
        {timeLeft && <span className="shrink-0 tabular-nums">{timeLeft}</span>}
      </div>
    </div>
  );
}
