"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowLeft, ArrowRight, Blocks, Gavel, Lock, Swords, Wallet } from "lucide-react";
import { INDEX_DUEL } from "@/lib/config";

/**
 * The pitch deck as web slides. ← → / Space / PageUp-Down to move, Home/End to jump, F for fullscreen,
 * and /pitch#3 deep-links a slide. Every number here is a fact about the product, checkable in the repo
 * or onchain; no market statistics are quoted without a source.
 */

const SITE = "index-clash.vercel.app";

function Eyebrow({ n, total, children }: { n: number; total: number; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-[12px] text-ink-3 tracking-[0.08em] uppercase">
      <span className="font-mono tabular-nums">
        {String(n).padStart(2, "0")} / {String(total).padStart(2, "0")}
      </span>
      <span aria-hidden className="w-6 h-px bg-rule" />
      <span>{children}</span>
    </div>
  );
}

function H2({ children }: { children: ReactNode }) {
  return <h2 className="wide mt-5 text-[30px] sm:text-[44px] leading-[1.04] font-bold max-w-[22ch]">{children}</h2>;
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`border border-ink bg-paper p-5 sm:p-6 ${className}`}>{children}</div>;
}

// ---------------------------------------------------------------- slides

function Intro() {
  const trio = [
    { b: "Coinbase tokenized stocks", d: "the assets you pick" },
    { b: "Chainlink NAV × B20 multiplier", d: "the price both sides agree on" },
    { b: "Base", d: "where the stake is held and the duel is settled" },
  ];
  return (
    <div className="flex flex-col items-start justify-center min-h-[62vh]">
      <div className="text-[12px] tracking-[0.3em] uppercase text-ink-3">Base Stocks Maxxing Season · Programmable Stock Markets</div>
      <h1 className="wide mt-6 text-[64px] sm:text-[112px] leading-[0.9] font-bold tracking-[-0.03em] flex items-center gap-5">
        <span aria-hidden className="flex shrink-0">
          <span className="w-8 h-8 sm:w-12 sm:h-12 border-2 border-ink bg-paper" />
          <span className="w-8 h-8 sm:w-12 sm:h-12 border-2 border-ink border-l-0 bg-ink" />
        </span>
        Index Clash
      </h1>
      <p className="mt-6 text-[22px] sm:text-[28px] font-semibold max-w-[30ch] leading-snug">
        Head-to-head stock index duels on Base.
      </p>
      <p className="mt-3 text-[17px] text-ink-2 max-w-[60ch] leading-relaxed">
        Build a weighted basket of real tokenized US stocks, stake USDC, and race another player on the clock. The contract
        reads the prices and pays the better basket. Nobody decides the winner.
      </p>
      <div className="mt-10 grid sm:grid-cols-3 gap-3 w-full max-w-[980px]">
        {trio.map((t) => (
          <div key={t.b} className="border-t-2 border-ink pt-3">
            <div className="text-[15px] font-semibold">{t.b}</div>
            <div className="text-[14px] text-ink-2">{t.d}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Numbers() {
  const stats = [
    { big: "10", k: "real US stocks", d: "AAPL, MSFT, NVDA, GOOGL, AMZN, META, TSLA, MSTR, SNDK, SPCX as Coinbase B20 tokens.", src: "IndexRegistry on Base Sepolia" },
    { big: "1 min", k: "shortest duel", d: "Clocks from one minute to 30 days. Fast enough to play live, long enough to hold a thesis.", src: "IndexDuel.minDuration = 60 s" },
    { big: "2%", k: "fee, nothing on a draw", d: "5 + 5 USDC pot → winner receives 9.80. An exact tie refunds both stakes.", src: "fee snapshotted per duel · cap 10%" },
    { big: "0", k: "people decide the winner", d: "settleDuel computes both returns onchain; anyone can call it, and a keeper does within ~20 s.", src: "IndexDuel.settleDuel" },
  ];
  const needed = ["A real strategy to express", "Prices nobody can fudge", "Payouts nobody can block"];
  return (
    <div>
      <H2>A market game should be decided by the market, not an operator.</H2>
      <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((s) => (
          <Card key={s.big}>
            <div className="font-mono text-[40px] sm:text-[48px] font-semibold leading-none tracking-[-0.04em] tabular-nums">{s.big}</div>
            <div className="mt-2 text-[15px] font-semibold">{s.k}</div>
            <p className="mt-2 text-[14px] text-ink-2 leading-relaxed">{s.d}</p>
            <div className="mt-3 text-[12px] text-ink-3 font-mono">{s.src}</div>
          </Card>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="text-[12px] uppercase tracking-[0.08em] text-ink-3 mr-2">what players need</span>
        {needed.map((n, i) => (
          <span key={n} className="inline-flex items-center gap-2 h-9 px-3 border border-rule bg-paper text-[14px]">
            <span className="font-mono text-[12px] text-ink-3">{i + 1}</span>
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}

function Problem() {
  const layers = [
    {
      t: "Prediction markets are yes / no",
      d: "A view on the market collapses into a single binary outcome. There's no way to express a thesis like \"mega-cap AI beats consumer tech this hour\".",
      e: "one question, two answers, no strategy",
    },
    {
      t: "Trading is solitary and speed-bound",
      d: "Playing your conviction means trading alone against algorithms, with real capital and no head-to-head game around it.",
      e: "no opponent, no score, no clock",
    },
    {
      t: "Someone has to say who won",
      d: "Fantasy and paper-trading apps settle on an operator's database. Prediction markets need a resolver. Players have to trust the result.",
      e: "results you can't verify yourself",
    },
  ];
  return (
    <div>
      <H2>Three layers of the problem</H2>
      <div className="mt-8 grid md:grid-cols-3 gap-3">
        {layers.map((l, i) => (
          <Card key={l.t}>
            <span className="font-mono text-[13px] text-ink-3">0{i + 1}</span>
            <h3 className="mt-2 text-[20px] font-bold leading-snug">{l.t}</h3>
            <p className="mt-3 text-[15px] text-ink-2 leading-relaxed">{l.d}</p>
            <div className="mt-4 text-[12px] text-ink-3">{l.e}</div>
          </Card>
        ))}
      </div>
      <p className="mt-8 text-[18px] font-semibold">There&rsquo;s no game where your stock thesis meets someone else&rsquo;s, with stakes, and the chain keeps score.</p>
    </div>
  );
}

function Solution() {
  const features = [
    { t: "Build an index in a minute", d: "Pick 3 to 8 tokenized stocks and weight them to 100%. That basket is your position.", s: "Basket builder" },
    { t: "Stake real USDC", d: "Both players lock the same stake in the contract. Winner takes the pot minus 2%.", s: "Circle USDC" },
    { t: "Start prices locked onchain", d: "When the challenger joins, both baskets' start prices are snapshotted in that same transaction.", s: "joinDuel" },
    { t: "Watch the race live", d: "Both returns tick every second on the duel page, with each stock's push on its basket.", s: "Live race" },
    { t: "Settled by the contract", d: "At the bell, the contract reads end prices and pays the higher weighted return. Anyone can trigger it.", s: "settleDuel" },
    { t: "Safe through splits and dividends", d: "Price = Chainlink NAV × B20 multiplier, so a 2-for-1 split doesn't look like a crash.", s: "NAV × multiplier" },
  ];
  return (
    <div>
      <H2>What we built: Index Clash, a duel arena for stock indexes.</H2>
      <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {features.map((f, i) => (
          <Card key={f.t}>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[13px] text-ink-3">{i + 1}</span>
              <span className="text-[11px] uppercase tracking-[0.08em] text-ink-3">{f.s}</span>
            </div>
            <h3 className="mt-3 text-[19px] font-bold leading-snug">{f.t}</h3>
            <p className="mt-2 text-[15px] text-ink-2 leading-relaxed">{f.d}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}

function Workflow() {
  const steps = [
    { icon: Blocks, phase: "build", t: "Build an index", d: "3–8 stocks, weights to 100%, a stake and a clock.", tag: "/create" },
    { icon: Lock, phase: "lock", t: "Lock it", d: "Approve USDC and createDuel. The duel is posted in the arena.", tag: "createDuel" },
    { icon: Swords, phase: "join", t: "A challenger joins", d: "Their own basket and a matching stake. Start prices for both are locked.", tag: "joinDuel" },
    { icon: Activity, phase: "race", t: "The race runs", d: "Both baskets' weighted returns tick live until the bell.", tag: "live race" },
    { icon: Gavel, phase: "settle", t: "Contract settles", d: "End prices read onchain; higher weighted return wins. Draw refunds both.", tag: "settleDuel", key: true },
    { icon: Wallet, phase: "paid", t: "Winner is paid", d: "Pot minus 2% straight to the winner's wallet. Same transaction.", tag: "USDC", end: true },
  ];
  return (
    <div>
      <H2>How it works, end to end</H2>
      <div className="relative mt-10">
        <div aria-hidden className="hidden lg:block absolute left-0 right-0 top-[54px] h-px bg-ink" />
        <ol className="grid sm:grid-cols-2 lg:grid-cols-6 gap-4">
          {steps.map((s, i) => {
            const Icon = s.icon;
            return (
              <li key={s.t} className="relative enter" style={{ animationDelay: `${i * 90}ms` }}>
                <div className="text-[11px] uppercase tracking-[0.08em] text-ink-3">
                  <span className="font-mono">{String(i + 1).padStart(2, "0")}</span> {s.phase}
                </div>
                <div
                  className={`relative mt-3 w-12 h-12 inline-flex items-center justify-center border-2 ${
                    s.key ? "bg-ink text-paper border-ink" : s.end ? "bg-gain text-paper border-gain" : "bg-paper border-ink"
                  }`}
                >
                  <Icon size={22} strokeWidth={1.75} />
                </div>
                <div className="mt-4">
                  <b className="text-[16px]">{s.t}</b>
                  <p className="mt-1.5 text-[14px] text-ink-2 leading-relaxed">{s.d}</p>
                  <span className="mt-2 inline-block font-mono text-[11px] px-1.5 py-0.5 border border-rule bg-paper">{s.tag}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="mt-8 flex flex-wrap gap-5 text-[13px] text-ink-2">
        <span className="inline-flex items-center gap-2">
          <i className="inline-block w-3 h-3 border-2 border-ink bg-paper" /> player action
        </span>
        <span className="inline-flex items-center gap-2">
          <i className="inline-block w-3 h-3 bg-ink" /> decided by the contract, not a person
        </span>
        <span className="inline-flex items-center gap-2">
          <i className="inline-block w-3 h-3 bg-gain" /> money to the winner
        </span>
      </div>
    </div>
  );
}

function Unique() {
  const Y = "✓";
  const N = "—";
  const cols = ["Strategy to express", "Head-to-head game", "Real stakes", "Result verifiable onchain", "Split / dividend safe"];
  const rows: string[][] = [
    ["Prediction markets", "yes / no", N, Y, "resolver", N],
    ["Trading apps", "single trades", N, Y, N, "broker"],
    ["Fantasy / paper trading", Y, Y, N, N, N],
    ["Index Clash", "3–8 stock index", Y, "USDC", Y, Y],
  ];
  const points = [
    ["Your index is your move", "A weighted basket is a real thesis, not a coin flip on one event."],
    ["The chain keeps score", "Start and end prices are read by the contract. No operator, no resolver."],
    ["Money can't get stuck", "Cancel while open, refund on oracle outage, full refund on a draw."],
  ];
  return (
    <div>
      <H2>Why Index Clash is different</H2>
      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[760px] text-[14px] tabular-nums border-t-2 border-ink">
          <thead>
            <tr className="text-left text-[12px] text-ink-3">
              <th className="py-3 pr-3 font-normal" />
              {cols.map((c) => (
                <th key={c} className="py-3 pr-3 font-normal">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const us = r[0] === "Index Clash";
              return (
                <tr key={r[0]} className={`border-t border-rule ${us ? "bg-ink text-paper font-semibold" : ""}`}>
                  {r.map((c, i) => (
                    <td key={i} className={`py-3 pr-3 ${i === 0 ? "pl-3" : ""} ${!us && c === N ? "text-ink-3" : ""}`}>
                      {c}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-6 grid md:grid-cols-3 gap-3">
        {points.map(([t, d]) => (
          <Card key={t}>
            <h3 className="text-[18px] font-bold">{t}</h3>
            <p className="mt-2 text-[15px] text-ink-2 leading-relaxed">{d}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}

function TryIt() {
  const links = [
    { k: "Play", v: SITE, href: `https://${SITE}` },
    { k: "Contract", v: `IndexDuel ${INDEX_DUEL.slice(0, 6)}…${INDEX_DUEL.slice(-4)}`, href: `https://sepolia.basescan.org/address/${INDEX_DUEL}` },
    { k: "API", v: "base-s1cd.onrender.com", href: "https://base-s1cd.onrender.com/api/health" },
    { k: "Code", v: "github.com/AZAR2305/Base", href: "https://github.com/AZAR2305/Base" },
  ];
  return (
    <div className="flex flex-col justify-center min-h-[58vh]">
      <H2>Live on Base Sepolia. Build an index and clash.</H2>
      <p className="mt-4 text-[17px] text-ink-2 max-w-[60ch] leading-relaxed">
        Connect a wallet, grab test USDC from faucet.circle.com, create a 1-minute duel and send the link to an opponent.
      </p>
      <div className="mt-10 grid sm:grid-cols-2 gap-3 max-w-[900px]">
        {links.map((l) => (
          <a key={l.k} href={l.href} target="_blank" rel="noreferrer" className="group border border-ink bg-paper p-5 no-underline text-ink hover:bg-ink hover:text-paper transition-colors">
            <div className="text-[11px] uppercase tracking-[0.08em] text-ink-3 group-hover:text-paper/70">{l.k}</div>
            <div className="mt-1 text-[18px] font-semibold font-mono break-all">{l.v}</div>
          </a>
        ))}
      </div>
      <p className="mt-10 text-[14px] text-ink-3">Solidity · Foundry · Next.js · RainbowKit · wagmi · viem · Node · Render · Vercel</p>
    </div>
  );
}

const SLIDES: { title: string; render: () => ReactNode }[] = [
  { title: "Index Clash", render: () => <Intro /> },
  { title: "By the numbers", render: () => <Numbers /> },
  { title: "The problem", render: () => <Problem /> },
  { title: "The solution", render: () => <Solution /> },
  { title: "Workflow", render: () => <Workflow /> },
  { title: "Why it's different", render: () => <Unique /> },
  { title: "Try it", render: () => <TryIt /> },
];

// ---------------------------------------------------------------- deck

export default function PitchPage() {
  const [i, setI] = useState(0);
  const deck = useRef<HTMLDivElement>(null);
  const total = SLIDES.length;

  const go = useCallback(
    (n: number) => {
      const next = Math.max(0, Math.min(total - 1, n));
      setI(next);
      window.history.replaceState(null, "", `#${next + 1}`);
      deck.current?.scrollTo({ top: 0 });
    },
    [total],
  );

  useEffect(() => {
    const n = Number(window.location.hash.slice(1));
    if (n >= 1 && n <= total) setI(n - 1);
  }, [total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (["ArrowRight", "PageDown", " "].includes(e.key)) {
        e.preventDefault();
        go(i + 1);
      } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
        e.preventDefault();
        go(i - 1);
      } else if (e.key === "Home") go(0);
      else if (e.key === "End") go(total - 1);
      else if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void deck.current?.requestFullscreen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, go, total]);

  return (
    // Covers the site nav and footer: the deck is its own full screen.
    <div ref={deck} className="fixed inset-0 z-[60] bg-ground overflow-y-auto flex flex-col" aria-roledescription="slide deck">
      <section key={i} className="flex-1 w-full max-w-[1180px] mx-auto px-5 sm:px-10 pt-10 sm:pt-14 pb-28 enter" aria-label={`Slide ${i + 1} of ${total}: ${SLIDES[i].title}`}>
        {i > 0 && (
          <Eyebrow n={i + 1} total={total}>
            {SLIDES[i].title}
          </Eyebrow>
        )}
        {SLIDES[i].render()}
      </section>

      <div className="fixed bottom-0 inset-x-0 z-[61] border-t border-rule bg-ground/95 backdrop-blur-[4px]">
        <div className="max-w-[1180px] mx-auto px-5 sm:px-10 h-16 flex items-center gap-4">
          <button
            onClick={() => go(i - 1)}
            disabled={i === 0}
            aria-label="Previous slide"
            className="w-11 h-11 inline-flex items-center justify-center border border-ink disabled:opacity-30 hover:bg-ink hover:text-paper transition-colors"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="flex items-center gap-2">
            {SLIDES.map((s, n) => (
              <button
                key={s.title}
                onClick={() => go(n)}
                title={s.title}
                aria-label={`Slide ${n + 1}: ${s.title}`}
                aria-current={n === i ? "step" : undefined}
                className={`h-2.5 transition-all ${n === i ? "w-8 bg-ink" : "w-2.5 bg-rule hover:bg-ink-3"}`}
              />
            ))}
          </div>
          <button
            onClick={() => go(i + 1)}
            disabled={i === total - 1}
            aria-label="Next slide"
            className="w-11 h-11 inline-flex items-center justify-center border border-ink disabled:opacity-30 hover:bg-ink hover:text-paper transition-colors"
          >
            <ArrowRight size={18} />
          </button>
          <span className="ml-auto hidden sm:inline text-[12px] text-ink-3">← → to move · F for fullscreen</span>
          <Link href="/" className="text-[13px] text-ink-2 ml-auto sm:ml-4">
            Open the app
          </Link>
        </div>
      </div>
    </div>
  );
}
