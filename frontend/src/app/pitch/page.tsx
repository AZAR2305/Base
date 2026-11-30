"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { INDEX_DUEL } from "@/lib/config";
import { useAssets } from "@/lib/hooks";
import { bps, usd } from "@/lib/format";
import { AssetLogo } from "@/components/AssetLogo";

/**
 * The pitch deck as web slides. ← → / Space / PageUp-Down to move, Home/End to jump, F for fullscreen,
 * and /pitch#3 deep-links a slide. Market and problem figures are the team's own sourced research, shown
 * with their sources; product facts are checkable in the repo or onchain.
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

/** Big slide title, the way the deck sets "Problem", "Market Opportunity", "We've built". */
function Display({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mt-4">
      <h2 className="wide text-[44px] sm:text-[72px] leading-[0.95] font-bold tracking-[-0.03em]">{children}</h2>
      {sub && <p className="mt-4 text-[17px] sm:text-[22px] font-semibold uppercase tracking-[-0.01em] leading-tight max-w-[62ch]">{sub}</p>}
    </div>
  );
}

function DarkTable({ head, rows, emphasis }: { head: string[]; rows: ReactNode[][]; emphasis?: number }) {
  return (
    <div className="mt-6 overflow-x-auto">
      <table className="w-full min-w-[680px] bg-clock text-paper text-[14px] sm:text-[15px]">
        <thead>
          <tr className="text-left">
            {head.map((h) => (
              <th key={h} className="px-4 py-3 font-semibold border-b border-[#33373a]">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-[#2a2e31] last:border-0 align-top">
              {r.map((c, j) => (
                <td key={j} className={`px-4 py-2.5 ${j === emphasis ? "" : "text-[#c8ccc4]"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Punch({ children }: { children: ReactNode }) {
  return <p className="mt-6 text-[15px] sm:text-[18px] font-semibold uppercase leading-snug max-w-[80ch]">{children}</p>;
}

// ---------------------------------------------------------------- slides

function Title() {
  const built = ["Base", "Coinbase tokenized stocks", "Chainlink NAV", "Circle USDC"];
  return (
    <div className="flex flex-col justify-center min-h-[64vh]">
      <span className="self-start px-4 py-2 bg-ink text-paper text-[13px] sm:text-[15px] font-bold uppercase leading-tight">
        Base Stocks Maxxing Season 2026
        <br />
        Programmable Stock Markets
      </span>
      <p className="mt-12 text-[22px] sm:text-[34px] font-semibold tracking-[-0.02em]">&ldquo;BUILD. CLASH. WIN.&rdquo;</p>
      <h1 className="wide text-[72px] sm:text-[132px] leading-[0.88] font-bold tracking-[-0.035em] flex items-center gap-5">
        <span aria-hidden className="flex shrink-0">
          <span className="w-9 h-9 sm:w-14 sm:h-14 border-2 border-ink bg-paper" />
          <span className="w-9 h-9 sm:w-14 sm:h-14 border-2 border-ink border-l-0 bg-ink" />
        </span>
        Index Clash
      </h1>
      <div className="mt-12 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-[15px] text-ink-2 mr-1">Built on</span>
        {built.map((b, i) => (
          <span key={b} className="inline-flex items-center gap-3">
            {i > 0 && <span className="text-ink-3">×</span>}
            <span className="px-3 py-1.5 border border-ink bg-paper text-[15px] font-semibold">{b}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Market() {
  const rows: ReactNode[][] = [
    ["Total notional volume (2025)", <><b>$44–51 billion</b> across all prediction markets</>, "Research aggregates"],
    ["Monthly growth", <>$1.2B (early 2025) → <b>$20B+ (Jan 2026)</b> → <b>$29.8B (Apr 2026)</b></>, "Market reports"],
    ["Polymarket alone", <><b>$25.7B</b> in March 2026; Q1 2026 ~$26.2B (+90% QoQ)</>, "Polymarket data"],
    ["Kalshi April 2026", <><b>$14.8B</b> in trading volume (+13% MoM)</>, "Kalshi data"],
    ["Bernstein forecast", <><b>$240B</b> industry volume in 2026 → <b>$1 trillion/year by 2030</b> (80% CAGR)</>, "Bernstein Research"],
    ["Active users (Q1 2026)", <><b>1.29M active wallets</b> on Polymarket alone</>, "On-chain analytics"],
    ["Retail share", <><b>82.3%</b> of users have &lt;$10K volume: a casual, game-like audience</>, "Polymarket analysis"],
  ];
  return (
    <div>
      <Display sub="People want to play markets. Prediction markets proved it, and they're in explosive, documented growth.">
        Market Opportunity
      </Display>
      <DarkTable head={["Metric", "Value", "Source"]} rows={rows} emphasis={1} />
      <Punch>
        A validated, high-growth category, but every product in it is a yes/no bet on an event. Index Clash brings that
        demand to real stocks, as a game of strategy.
      </Punch>
    </div>
  );
}

function ProblemRegulation() {
  const rows: ReactNode[][] = [
    ["Spain", "Blocked May 2026: investigation launched, ISPs legally mandated to cut access"],
    ["India", "Blocked May 2026 under online gambling restrictions"],
    ["Indonesia", "Blocked May 2026"],
    ["Brazil", "Blocked April 2026"],
    ["Argentina", "Suspended March 2026"],
    ["France, Belgium, Germany, Netherlands", "Blocked (France / Belgium since 2024)"],
    ["Australia, Switzerland, Italy, Poland, Romania, Hungary, Portugal, Taiwan, Thailand, Japan, China, Ukraine", "Restricted or blocked"],
    ["Minnesota (USA)", "First US state to pass a law banning prediction markets"],
    ["14 other US states", "Active legislation pending"],
  ];
  return (
    <div>
      <Display sub="1. The regulatory wipeout is happening right now">Problem</Display>
      <p className="mt-3 text-[16px] text-ink-2 max-w-[80ch]">
        Polymarket and Kalshi are classified as unlicensed gambling because users bet on uncertain future events for money.
      </p>
      <DarkTable head={["Country / Region", "Status"]} rows={rows} emphasis={0} />
    </div>
  );
}

function ProblemBots() {
  return (
    <div>
      <Display sub="2. Retail users are getting destroyed by bots">Problem</Display>
      <p className="mt-10 text-[17px] sm:text-[22px] font-semibold uppercase leading-snug max-w-[70ch]">
        Bloomberg&rsquo;s April 2026 analysis of Polymarket data revealed a structural problem no UI polish can fix:
      </p>
      <ul className="mt-6 space-y-3 text-[20px] sm:text-[30px] leading-tight tracking-[-0.01em]">
        {[
          "100,000+ accounts each lost at least $1,000 on Polymarket since early 2025",
          "That is nearly twice the number that made $1,000+",
          "Systematic bots are the primary winners across most market categories",
        ].map((b) => (
          <li key={b} className="flex gap-4">
            <span aria-hidden className="mt-3 sm:mt-4 w-2.5 h-2.5 bg-ink shrink-0" />
            {b}
          </li>
        ))}
      </ul>
      <Punch>
        Retail players are subsidising algorithmic traders. In Index Clash, both baskets are locked before the clock starts.
        There&rsquo;s no order book to front-run; the better thesis wins.
      </Punch>
    </div>
  );
}

function ProblemDry() {
  return (
    <div>
      <Display sub="3. Existing products are one-dimensional and dry">Problem</Display>
      <ul className="mt-10 space-y-3 text-[20px] sm:text-[32px] leading-tight tracking-[-0.01em]">
        {[
          "Single yes/no outcomes with no strategy expression",
          "No social identity or reputation built around market skill",
          "Illiquid markets that are hard to exit early",
          "Opaque AMM pricing casual users can't easily understand",
          "No way to play real stocks head to head",
          "No creativity: everyone bets the same binary way",
        ].map((b) => (
          <li key={b} className="flex gap-4">
            <span aria-hidden className="mt-3 sm:mt-4 w-2.5 h-2.5 bg-ink shrink-0" />
            {b}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Versus() {
  const white = ["NVDAc", "TSLAc", "METAc"];
  const black = ["AAPLc", "MSFTc", "GOOGLc"];
  const assets = useAssets();
  const quotes = useQuery({ queryKey: ["pitch-quotes"], queryFn: () => api.quotes([...white, ...black]), refetchInterval: 5_000 });
  const prices = useQuery({ queryKey: ["prices"], queryFn: api.snapshot });
  const logo = (s: string) => assets.data?.find((a) => a.symbol === s)?.logoUrl;
  const chip = (s: string) => {
    const p = quotes.data?.quotes[s]?.price;
    const nav = prices.data?.assets.find((a) => a.symbol === s)?.price;
    const mv = p && nav ? Math.round((p / nav - 1) * 10_000) : null;
    return (
      <span className="flex flex-col items-center gap-2" key={s}>
        <span className="rounded-full border-2 border-ink bg-paper p-2">
          <AssetLogo symbol={s} src={logo(s)} size={64} />
        </span>
        <span className="text-[14px] font-semibold">{s.replace(/c$/, "")}</span>
        <span className="font-mono text-[12px] tabular-nums text-ink-2">
          {p ? usd(p) : "—"} <span className={mv == null || mv === 0 ? "" : mv > 0 ? "text-gain" : "text-loss"}>{bps(mv)}</span>
        </span>
      </span>
    );
  };
  return (
    <div>
      <Display>Index Clash</Display>
      <p className="mt-4 text-[17px] sm:text-[24px] font-semibold uppercase leading-tight max-w-[70ch]">
        The first skill-based stock index duel game on Base, turning market conviction into head-to-head competition
        instead of a boring yes/no bet.
      </p>
      <div className="mt-10 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-8">
        <div className="flex flex-col items-center gap-4">
          <span className="text-[13px] uppercase tracking-[0.08em] text-ink-2">White&rsquo;s index</span>
          <div className="flex flex-wrap justify-center gap-6">{white.map(chip)}</div>
        </div>
        <div className="wide text-[72px] sm:text-[110px] font-bold leading-none text-center">
          VS
        </div>
        <div className="flex flex-col items-center gap-4">
          <span className="text-[13px] uppercase tracking-[0.08em] text-ink-2">Black&rsquo;s index</span>
          <div className="flex flex-wrap justify-center gap-6">{black.map(chip)}</div>
        </div>
      </div>
      <p className="mt-8 text-[13px] text-ink-3 text-center">Live market prices, change since each stock&rsquo;s last onchain price.</p>
    </div>
  );
}

function TrackFit() {
  const ideas = [
    { t: "Build-your-own stock indexes", us: true },
    { t: "Covered call and put desks", us: false },
    { t: "Borrow against your stocks", us: false },
    { t: "Earnings prediction markets", us: false },
  ];
  return (
    <div>
      <Display sub="Programmable Stock Markets: create net-new stock market primitives, e.g. custom portfolios, indexes, structured products, financing tools, prediction markets.">
        Built for the track
      </Display>
      <div className="mt-8 grid md:grid-cols-[1fr_1.2fr] gap-6 items-start">
        <div>
          <div className="text-[12px] uppercase tracking-[0.08em] text-ink-3">Base&rsquo;s own ideas to build</div>
          <ul className="mt-3 border-t-2 border-ink">
            {ideas.map((i) => (
              <li key={i.t} className={`flex items-center justify-between gap-4 py-3 px-3 border-b border-rule text-[17px] ${i.us ? "bg-ink text-paper font-semibold" : "text-ink-2"}`}>
                {i.t}
                {i.us && <span className="text-[11px] uppercase tracking-[0.08em] px-2 py-0.5 bg-paper text-ink">this is us</span>}
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-3">
          {[
            ["A net-new primitive", "Custom stock indexes that duel each other: a weighted basket becomes a position you can stake on and compete with."],
            ["Built on the tokenized stocks stack", "Prices are NAV × the token's multiplier, the same reference values Base's Tokenized Stocks API exposes, so returns survive splits and dividends."],
            ["Market infrastructure, onchain", "IndexRegistry.getPrice() is reusable price infrastructure; settlement runs entirely in the contract."],
          ].map(([t, d]) => (
            <div key={t} className="border border-ink bg-paper p-5">
              <h3 className="text-[18px] font-bold">{t}</h3>
              <p className="mt-1.5 text-[15px] text-ink-2 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Built() {
  const steps = [
    ["Build your index", "e.g. 40% NVDAc, 35% TSLAc, 25% METAc: 3 to 8 real tokenized stocks"],
    ["Stake USDC", "No premium, no house: your stake goes into the contract's escrow"],
    ["Opponent builds theirs and matches the stake", "Start prices for both indexes are locked onchain the moment they join"],
    ["After the clock: the best-performing index wins", "The contract reads end prices and pays the pot minus 2%. A draw refunds both."],
  ];
  return (
    <div>
      <Display sub="Index Clash: create custom stock indexes and compete instead of boring yes / no">We&rsquo;ve built</Display>
      <div className="mt-6 text-[18px] text-ink-2">How it works:</div>
      <ol className="mt-4 space-y-4">
        {steps.map(([t, d], i) => (
          <li key={t} className="grid grid-cols-[48px_1fr] gap-4 items-baseline">
            <span className="wide text-[34px] font-bold leading-none">{i + 1}.</span>
            <span>
              <span className="block text-[22px] sm:text-[30px] font-semibold leading-tight tracking-[-0.01em]">{t}</span>
              <span className="block mt-1 text-[15px] sm:text-[17px] text-ink-2">{d}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-10 wide text-[26px] sm:text-[40px] font-bold leading-tight tracking-[-0.02em]">
        Winner takes the pot. Loser loses the stake. Simple.
      </p>
      <p className="mt-2 text-[14px] text-ink-3">5 + 5 USDC pot → winner receives 9.80 USDC · settled by the contract, triggerable by anyone</p>
    </div>
  );
}

function Demo() {
  return (
    <div className="flex flex-col items-center justify-center text-center min-h-[64vh]">
      <div aria-hidden className="w-full h-px bg-ink mb-16" />
      <h2 className="wide text-[96px] sm:text-[160px] font-bold leading-none tracking-[-0.04em]">Demo</h2>
      <a
        href={`https://${SITE}`}
        target="_blank"
        rel="noreferrer"
        className="mt-12 inline-flex items-center gap-3 h-14 px-7 bg-ink text-paper text-[18px] font-semibold no-underline hover:bg-[#2c2f32] transition-colors"
      >
        {SITE}
        <ArrowRight size={20} />
      </a>
      <p className="mt-4 text-[14px] text-ink-3">Live on Base Sepolia · create a 1-minute duel and race it</p>
    </div>
  );
}

function Thanks() {
  const links = [
    { k: "Play", v: SITE, href: `https://${SITE}` },
    { k: "Contract", v: `IndexDuel ${INDEX_DUEL.slice(0, 6)}…${INDEX_DUEL.slice(-4)}`, href: `https://sepolia.basescan.org/address/${INDEX_DUEL}` },
    { k: "Code", v: "github.com/AZAR2305/Base", href: "https://github.com/AZAR2305/Base" },
  ];
  return (
    <div className="flex flex-col items-center justify-center text-center min-h-[64vh]">
      <h2 className="wide text-[96px] sm:text-[150px] font-bold leading-[0.9] tracking-[-0.04em]">
        Thank
        <br />
        you
      </h2>
      <div className="mt-12 flex flex-wrap justify-center gap-3">
        {links.map((l) => (
          <a key={l.k} href={l.href} target="_blank" rel="noreferrer" className="group border border-ink bg-paper px-5 py-3 no-underline text-ink hover:bg-ink hover:text-paper transition-colors text-left">
            <div className="text-[11px] uppercase tracking-[0.08em] text-ink-3 group-hover:text-paper/70">{l.k}</div>
            <div className="mt-0.5 text-[15px] font-semibold font-mono">{l.v}</div>
          </a>
        ))}
      </div>
    </div>
  );
}

const SLIDES: { title: string; render: () => ReactNode }[] = [
  { title: "Index Clash", render: () => <Title /> },
  { title: "Market opportunity", render: () => <Market /> },
  { title: "Problem: regulation", render: () => <ProblemRegulation /> },
  { title: "Problem: bots", render: () => <ProblemBots /> },
  { title: "Problem: dry products", render: () => <ProblemDry /> },
  { title: "Index Clash", render: () => <Versus /> },
  { title: "Track fit", render: () => <TrackFit /> },
  { title: "We've built", render: () => <Built /> },
  { title: "Demo", render: () => <Demo /> },
  { title: "Thank you", render: () => <Thanks /> },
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
      <section
        key={i}
        className="flex-1 w-full max-w-[1240px] mx-auto px-5 sm:px-10 pt-10 sm:pt-12 pb-28 enter"
        aria-label={`Slide ${i + 1} of ${total}: ${SLIDES[i].title}`}
      >
        {i > 0 && (
          <Eyebrow n={i + 1} total={total}>
            {SLIDES[i].title}
          </Eyebrow>
        )}
        {SLIDES[i].render()}
      </section>

      <div className="fixed bottom-0 inset-x-0 z-[61] border-t border-rule bg-ground/95 backdrop-blur-[4px]">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-10 h-16 flex items-center gap-4">
          <button
            onClick={() => go(i - 1)}
            disabled={i === 0}
            aria-label="Previous slide"
            className="w-11 h-11 inline-flex items-center justify-center border border-ink disabled:opacity-30 hover:bg-ink hover:text-paper transition-colors"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="flex items-center gap-1.5">
            {SLIDES.map((s, n) => (
              <button
                key={n}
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
          <span className="ml-auto hidden sm:inline text-[12px] text-ink-3 font-mono tabular-nums">
            {i + 1} / {total} · ← → to move · F for fullscreen
          </span>
          <Link href="/" className="text-[13px] text-ink-2 ml-auto sm:ml-4">
            Open the app
          </Link>
        </div>
      </div>
    </div>
  );
}
