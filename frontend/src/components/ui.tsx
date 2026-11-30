"use client";

import Link from "next/link";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import type { Duel, DuelStatus } from "@/lib/api";
import { ago, bps, clock, resultNotation } from "@/lib/format";

/* ── Buttons ──────────────────────────────────────────────────────────────── */

type Variant = "primary" | "secondary" | "ghost";

const base =
  "inline-flex items-center justify-center gap-2 h-11 px-5 text-[15px] font-semibold tracking-[-0.005em] " +
  "transition-[background-color,color,border-color,transform] duration-150 ease-out active:translate-y-px " +
  "disabled:opacity-45 disabled:pointer-events-none select-none whitespace-nowrap";

const variants: Record<Variant, string> = {
  primary: "bg-ink text-paper hover:bg-[#2c2f32]",
  secondary: "border border-ink text-ink hover:bg-ink hover:text-paper",
  ghost: "text-ink-2 hover:text-ink underline decoration-rule hover:decoration-ink",
};

export function Button({ variant = "primary", className = "", ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

/** Copies a duel's link so the creator can send it to an opponent. */
export function CopyLink({ path, className = "" }: { path: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}${path}`);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt("Copy this link", `${window.location.origin}${path}`);
        }
      }}
      className={`${base} ${variants.secondary} ${className}`}
      aria-live="polite"
    >
      {copied ? "Link copied" : "Copy invite link"}
    </button>
  );
}

/* ── Player markers: White (creator) and Black (opponent) ─────────────────── */

export function PlayerMark({ side, size = 12 }: { side: "white" | "black"; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 border border-ink"
      style={{ width: size, height: size, background: side === "white" ? "var(--paper)" : "var(--ink)" }}
    />
  );
}

export function SideLabel({ side }: { side: "white" | "black" }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-2">
      <PlayerMark side={side} size={10} />
      {side === "white" ? "White · creator" : "Black · challenger"}
    </span>
  );
}

/* ── Signed return. Colour is reserved; the sign always carries the meaning. ── */

export function Ret({ v, className = "", digits = 2 }: { v: number | null | undefined; className?: string; digits?: number }) {
  const tone = v == null || v === 0 ? "text-ink-2" : v > 0 ? "text-gain" : "text-loss";
  return <span className={`tabular-nums ${tone} ${className}`}>{bps(v, digits)}</span>;
}

/* ── Status ───────────────────────────────────────────────────────────────── */

const statusCopy: Record<DuelStatus, string> = {
  OPEN: "Open",
  ACTIVE: "On the clock",
  SETTLED: "Settled",
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

export function StatusTag({ duel }: { duel: Duel }) {
  const result = resultNotation(duel);
  if (result) {
    const tone = result === "½–½" ? "bg-draw-tint text-draw" : "bg-paper-2 text-ink";
    return (
      <span className={`inline-flex items-center h-6 px-2 text-[12px] font-semibold tabular-nums ${tone}`}>
        {result}
      </span>
    );
  }
  if (duel.status === "ACTIVE" && duel.settleable) {
    return <span className="inline-flex items-center h-6 px-2 text-[12px] font-semibold bg-ink text-paper">Flag down</span>;
  }
  const tone =
    duel.status === "ACTIVE"
      ? "border border-ink text-ink"
      : duel.status === "OPEN"
        ? "bg-paper text-ink border border-rule"
        : "text-ink-3 border border-rule";
  return (
    <span className={`inline-flex items-center gap-1.5 h-6 px-2 text-[12px] font-medium ${tone}`}>
      {duel.status === "ACTIVE" && <span aria-hidden className="w-1.5 h-1.5 bg-ink tick" />}
      {statusCopy[duel.status]}
    </span>
  );
}

/* ── Time ─────────────────────────────────────────────────────────────────── */

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function Countdown({ to, className = "" }: { to: number; className?: string }) {
  const now = useNow();
  return <span className={`font-mono tabular-nums ${className}`}>{clock(to * 1000 - now)}</span>;
}

/** Join window draining: the bar empties as the deadline approaches. */
export function Drain({ from, to }: { from: number; to: number }) {
  const now = useNow(5000) / 1000;
  const left = Math.max(0, Math.min(1, (to - now) / Math.max(1, to - from)));
  return (
    <span className="relative block h-[3px] w-full bg-rule overflow-hidden" aria-hidden>
      <span className="drain absolute inset-0 bg-ink transition-transform duration-1000" style={{ transform: `scaleX(${left})` }} />
    </span>
  );
}

/** Every live figure carries its as-of time. */
export function AsOf({ ms, stale }: { ms?: number | null; stale?: boolean }) {
  const now = useNow(5000);
  void now;
  if (!ms) return null;
  return (
    <span className="text-[12px] text-ink-3 tabular-nums">
      {stale ? "Feeds stale · " : ""}as of {ago(ms)}
    </span>
  );
}

/* ── Containers & states ──────────────────────────────────────────────────── */

export function Wrap({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1240px] px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function PageHead({ title, lede, children }: { title: string; lede?: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-b border-rule">
      <Wrap className="pt-12 pb-8 sm:pt-16 sm:pb-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-[640px]">
          <h1 className="wide text-[34px] sm:text-[44px] leading-[1.02] font-bold enter">{title}</h1>
          {lede && <p className="mt-3 text-[16px] leading-relaxed text-ink-2 enter-2">{lede}</p>}
        </div>
        {children && <div className="enter-2 flex flex-wrap gap-3">{children}</div>}
      </Wrap>
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "warn"; children: ReactNode }) {
  const t =
    tone === "error"
      ? "border-loss bg-loss-tint text-[#6e1f19]"
      : tone === "warn"
        ? "border-draw bg-draw-tint text-[#5c4512]"
        : "border-rule bg-paper text-ink-2";
  return <div className={`border px-4 py-3 text-[14px] leading-relaxed ${t}`}>{children}</div>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block bg-paper-2 animate-pulse ${className}`} />;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border border-dashed border-rule px-6 py-12 text-center">
      <p className="text-[17px] font-semibold">{title}</p>
      {children && <div className="mt-2 text-[14px] text-ink-2">{children}</div>}
    </div>
  );
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-3">
      <dt className="text-[12px] text-ink-3">{label}</dt>
      <dd className="text-[17px] font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
