"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useAccount } from "wagmi";
import BasketBuilder, { basketIssue, type Pick } from "@/components/BasketBuilder";
import ClockFaces from "@/components/ClockFaces";
import { LineupTable } from "@/components/Lineup";
import { WalletButton } from "@/components/Nav";
import ReturnChart from "@/components/ReturnChart";
import { AsOf, Button, CopyLink, Notice, PlayerMark, Ret, Skeleton, StatusTag, useNow, Wrap } from "@/components/ui";
import { api, type Duel, type Leg, type LiveLeg } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { marketCopy, useLiveDuel } from "@/lib/live";
import { clockFromDuel, type ClockState } from "@/lib/clock";
import { explorerAddress, explorerTx } from "@/lib/config";
import { bps, duration, hideCreatorWeights, resultNotation, sameAddr, shortAddr, usdc } from "@/lib/format";
import { useApiConfig, useAssets, useDuel, useHistory, usePrices } from "@/lib/hooks";
import { stepCopy, useDuelAction, useUsdc } from "@/lib/tx";

const dt = (s: number | null) =>
  s ? new Date(s * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

export default function DuelPage() {
  const { id } = useParams<{ id: string }>();
  const duel = useDuel(id);
  const { address: viewer } = useAccount();
  const history = useHistory(id, duel.data?.status === "ACTIVE");
  const isActive = duel.data?.status === "ACTIVE";
  const { live, series, running } = useLiveDuel(id, isActive, duel.data?.endTime);
  const assets = useAssets();
  const logos = Object.fromEntries((assets.data ?? []).map((a) => [a.symbol, a.logoUrl]));
  const marketW = live?.creatorReturnBps ?? null;
  const marketB = live?.opponentReturnBps ?? null;
  const hasMarket = isActive && marketW != null && marketB != null;

  if (duel.isLoading)
    return (
      <Wrap className="py-16 flex flex-col gap-6">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-48 w-full" />
      </Wrap>
    );
  if (duel.isError || !duel.data)
    return (
      <Wrap className="py-16 max-w-[640px]">
        <h1 className="text-[28px] font-bold">Duel #{id} couldn&rsquo;t load</h1>
        <div className="mt-4">
          <Notice tone="error">{(duel.error as Error)?.message ?? "Not found."}</Notice>
        </div>
        <Link href="/duels" className="mt-6 inline-block text-ink">Back to the arena</Link>
      </Wrap>
    );

  const d = duel.data;
  const result = resultNotation(d);
  // While open, a challenger sees which stocks White picked but not how they are weighted.
  const hideWhite = hideCreatorWeights(d, viewer);

  return (
    <>
      <div className="border-b border-rule">
        <Wrap className="pt-10 pb-8">
          <nav aria-label="Breadcrumb" className="text-[13px] text-ink-3 mb-3">
            <Link href="/duels" className="text-ink-2">Arena</Link> <span aria-hidden>/</span> Duel #{d.id}
          </nav>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 className="wide text-[36px] sm:text-[48px] font-bold leading-none">
              Duel #{d.id}
              {result && <span className="ml-4 font-mono font-semibold">{result}</span>}
            </h1>
            {!result && <StatusTag duel={d} />}
            {d.live && <AsOf ms={d.live.asOf} stale={d.live.pricesStale} />}
          </div>
          <p className="mt-3 text-[15px] text-ink-2 tabular-nums">
            {usdc(d.stakeUsdc)} each · pot {usdc(d.potUsdc)} · {duration(d.durationSec)} clock · {(d.feeBps / 100).toFixed(0)}% fee
          </p>
          <DuelSteps d={d} />
        </Wrap>
      </div>

      <Wrap className="pt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-10 min-w-0">
          {d.status === "SETTLED" && <ResultBanner d={d} />}
          <ClockFaces state={hasMarket ? withMarket(clockFromDuel(d), marketW!, marketB!) : clockFromDuel(d, hideWhite)} />

          {(d.status === "ACTIVE" || d.status === "SETTLED") && (
            <section aria-labelledby="chart-h">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 id="chart-h" className="text-[18px] font-bold">
                  {hasMarket ? (running ? "Live race: weighted market return" : "The race to the bell, on market prices") : "Weighted return since the start"}
                </h2>
                {hasMarket && live && running && (
                  <span className="text-[12px] text-ink-3 inline-flex items-center gap-2">
                    <span aria-hidden className="w-1.5 h-1.5 bg-ink tick" />
                    {marketCopy[live.marketState]} · ticks every second
                  </span>
                )}
              </div>
              {hasMarket ? (
                series.length > 1 ? <ReturnChart points={series} /> : <Skeleton className="h-64 w-full" />
              ) : history.data ? (
                <ReturnChart points={history.data.points} />
              ) : (
                <Skeleton className="h-64 w-full" />
              )}
              {hasMarket && (
                <p className="mt-3 text-[13px] text-ink-3 leading-relaxed">
                  Live market prices of the underlying stocks, from each duel&rsquo;s start minute. The contract settles on its onchain price
                  feeds at the bell: right now that reads White <span className="tabular-nums">{bps(d.live?.creatorReturnBps)}</span>, Black{" "}
                  <span className="tabular-nums">{bps(d.live?.opponentReturnBps)}</span>.
                </p>
              )}
            </section>
          )}

          <div className="grid gap-10 md:grid-cols-2">
            <Side
              title="White"
              sub="Creator"
              player={d.creator}
              ret={d.status === "SETTLED" ? d.creatorReturnBps : hasMarket ? marketW : d.live?.creatorReturnBps}
              won={sameAddr(d.winner, d.creator)}
            >
              <LineupTable legs={hasMarket ? marketLegs(d.creatorIndex, live?.legs?.creator) : d.creatorIndex} logos={logos} hideWeights={hideWhite} />
            </Side>
            <Side
              title="Black"
              sub="Challenger"
              player={d.opponent}
              ret={d.status === "SETTLED" ? d.opponentReturnBps : hasMarket ? marketB : d.live?.opponentReturnBps}
              won={sameAddr(d.winner, d.opponent)}
            >
              {d.opponentIndex.length ? (
                <LineupTable legs={hasMarket ? marketLegs(d.opponentIndex, live?.legs?.opponent) : d.opponentIndex} logos={logos} />
              ) : (
                <p className="text-[14px] text-ink-2 py-4 border-t border-rule">Seat open. The first challenger to join picks this basket.</p>
              )}
            </Side>
          </div>
        </div>

        <aside className="flex flex-col gap-8 lg:sticky lg:top-24 self-start">
          <Actions d={d} />
          <Details d={d} />
        </aside>
      </Wrap>
    </>
  );
}

/** The clock on market prices: same duel, live returns and leader from the market view. */
function withMarket(s: ClockState, w: number, b: number): ClockState {
  return {
    ...s,
    white: { ...s.white, returnBps: w },
    black: { ...s.black, returnBps: b },
    leader: w > b ? "white" : b > w ? "black" : "tie",
  };
}

/** Line-up rows priced from the market: start = the duel's start-minute price, now = latest trade. */
function marketLegs(legs: Leg[], live?: LiveLeg[]): Leg[] {
  if (!live) return legs;
  return legs.map((l) => {
    const m = live.find((x) => x.symbol === l.symbol);
    return m?.base && m.price ? { ...l, startPrice: m.base, currentPrice: m.price, endPrice: null } : l;
  });
}

/** Where this duel is in its life: posted → challenger joined → on the clock → result. */
function DuelSteps({ d }: { d: Duel }) {
  const now = useNow() / 1000;
  const ended = d.status === "CANCELLED" || d.status === "REFUNDED";
  const steps: { label: string; detail: string; done: boolean; current: boolean }[] = [
    { label: "Posted", detail: `White staked ${usdc(d.stakeUsdc, 0)}`, done: true, current: d.status === "OPEN" },
    {
      label: "Challenger joined",
      detail: d.opponent ? `Black staked ${usdc(d.stakeUsdc, 0)}` : ended ? "Nobody joined" : "Seat open",
      done: !!d.opponent,
      current: false,
    },
    {
      label: "On the clock",
      detail: d.endTime ? (now < d.endTime ? `Bell in ${Math.max(0, Math.ceil(d.endTime - now))} s` : "Bell rung") : `${duration(d.durationSec)} once joined`,
      done: d.status === "SETTLED" || (d.status === "ACTIVE" && !!d.endTime && now >= d.endTime),
      current: d.status === "ACTIVE" && !!d.endTime && now < d.endTime,
    },
    {
      label: ended ? (d.status === "CANCELLED" ? "Cancelled" : "Refunded") : "Result",
      detail:
        d.status === "SETTLED"
          ? d.isDraw
            ? "Draw, stakes refunded"
            : `${sameAddr(d.winner, d.creator) ? "White" : "Black"} paid ${usdc(d.potUsdc * (1 - d.feeBps / 10000))}`
          : ended
            ? "Stakes returned"
            : d.settleable
              ? "Ready to settle"
              : "Best index takes the pot",
      done: d.status === "SETTLED" || ended,
      current: d.settleable,
    },
  ];
  return (
    <ol className="mt-6 grid grid-cols-2 md:grid-cols-4 border-t border-ink" aria-label="Duel progress">
      {steps.map((s, i) => (
        <li key={s.label} className={`pt-3 pb-1 pr-4 ${i % 2 ? "" : ""}`} aria-current={s.current ? "step" : undefined}>
          <span className="flex items-center gap-2 text-[14px] font-semibold">
            <span
              aria-hidden
              className={`w-3 h-3 border border-ink shrink-0 ${s.done ? "bg-ink" : s.current ? "bg-paper tick" : "bg-transparent opacity-40"}`}
            />
            <span className={s.done || s.current ? "text-ink" : "text-ink-3"}>{s.label}</span>
          </span>
          <span className="block mt-1 ml-5 text-[13px] text-ink-2 tabular-nums">{s.detail}</span>
        </li>
      ))}
    </ol>
  );
}

/** Plain-language outcome: whose index won, by how much, and what the winner was paid. */
function ResultBanner({ d }: { d: Duel }) {
  const w = d.creatorReturnBps ?? 0;
  const b = d.opponentReturnBps ?? 0;
  const payout = d.potUsdc * (1 - d.feeBps / 10000);
  if (d.isDraw)
    return (
      <section className="border border-draw bg-draw-tint p-5 sm:p-6">
        <h2 className="wide text-[24px] sm:text-[30px] font-bold leading-tight">Dead level: ½–½</h2>
        <p className="mt-2 text-[15px] text-[#5c4512]">
          Both indexes returned exactly <span className="font-semibold tabular-nums">{bps(w)}</span>. Each player got their{" "}
          {usdc(d.stakeUsdc)} back and no fee was taken.
        </p>
      </section>
    );
  const whiteWon = sameAddr(d.winner, d.creator);
  return (
    <section className="border border-ink bg-paper p-5 sm:p-6">
      <h2 className="wide text-[24px] sm:text-[30px] font-bold leading-tight inline-flex items-center gap-3">
        <PlayerMark side={whiteWon ? "white" : "black"} size={16} />
        {whiteWon ? "White's" : "Black's"} index won
      </h2>
      <p className="mt-2 text-[15px] text-ink-2 tabular-nums">
        <span className="text-gain font-semibold">{bps(whiteWon ? w : b)}</span> against{" "}
        <span className="text-loss font-semibold">{bps(whiteWon ? b : w)}</span>.{" "}
        <a href={explorerAddress(d.winner!)} target="_blank" rel="noreferrer" className="font-mono text-ink">
          {shortAddr(d.winner)}
        </a>{" "}
        was paid <span className="font-semibold text-ink">{usdc(payout)}</span>: both {usdc(d.stakeUsdc)} stakes minus the{" "}
        {(d.feeBps / 100).toFixed(0)}% fee.
      </p>
    </section>
  );
}

function Side({ title, sub, player, ret, won, children }: { title: string; sub: string; player: string | null; ret?: number | null; won: boolean; children: React.ReactNode }) {
  return (
    <section>
      <div className="flex items-end justify-between gap-3 pb-3">
        <div>
          <h2 className="text-[18px] font-bold inline-flex items-center gap-2">
            <PlayerMark side={title === "White" ? "white" : "black"} />
            {title} <span className="text-ink-3 font-normal text-[14px]">{sub}</span>
            {won && <span className="ml-1 text-[12px] font-semibold px-1.5 py-0.5 bg-gain-tint text-[#174d2b]">Won</span>}
          </h2>
          {player && (
            <a href={explorerAddress(player)} target="_blank" rel="noreferrer" className="block mt-1 font-mono text-[12px] text-ink-2">
              {shortAddr(player)}
            </a>
          )}
        </div>
        {ret != null && <Ret v={ret} className="text-[24px] font-bold" />}
      </div>
      {children}
    </section>
  );
}

function Actions({ d }: { d: Duel }) {
  const { address, isConnected } = useAccount();
  const cfg = useApiConfig();
  const prices = usePrices();
  const keeper = useQuery({ queryKey: ["keeper"], queryFn: api.keeper, staleTime: 30_000 });
  const { balance } = useUsdc();
  const tx = useDuelAction();
  const now = useNow() / 1000;
  const [joining, setJoining] = useState(false);
  const [picks, setPicks] = useState<Pick[]>([]);

  const isCreator = sameAddr(address, d.creator);
  const windowOpen = now < d.joinDeadline;
  const grace = cfg.data?.limits.settlementGracePeriodSec ?? 604800;
  const refundable = d.status === "ACTIVE" && d.endTime != null && now > d.endTime + grace;
  const stakeRaw = BigInt(d.stake);

  const panel = (title: string, body: React.ReactNode) => (
    <section className="border border-ink bg-paper" aria-labelledby="act-h">
      <h2 id="act-h" className="px-5 py-4 border-b border-rule text-[16px] font-bold">{title}</h2>
      <div className="p-5 flex flex-col gap-3">
        {body}
        {tx.busy && <p className="text-[13px] text-ink-2" aria-live="polite">{stepCopy[tx.step]}</p>}
        {tx.error && <Notice tone="error">{tx.error}</Notice>}
        {tx.step === "done" && tx.hash && (
          <Notice>
            Confirmed. <a href={explorerTx(tx.hash)} target="_blank" rel="noreferrer" className="text-ink">View transaction</a>
          </Notice>
        )}
      </div>
    </section>
  );

  const needWallet = !isConnected ? <WalletButton full /> : null;

  if (d.status === "SETTLED") {
    const payout = d.potUsdc * (1 - d.feeBps / 10000);
    return panel(
      d.isDraw ? "Drawn: ½–½" : "Settled",
      <p className="text-[15px] leading-relaxed text-ink-2">
        {d.isDraw ? (
          <>Both baskets returned exactly the same. Each player got their {usdc(d.stakeUsdc)} back, no fee taken.</>
        ) : (
          <>
            <span className="font-mono text-ink">{shortAddr(d.winner)}</span> ({sameAddr(d.winner, d.creator) ? "White" : "Black"}) took {usdc(payout)}.
            {sameAddr(d.winner, address) && <span className="block mt-2 font-semibold text-gain">That&rsquo;s you.</span>}
          </>
        )}
      </p>,
    );
  }

  if (d.status === "CANCELLED" || d.status === "REFUNDED")
    return panel(d.status === "CANCELLED" ? "Cancelled" : "Refunded", <p className="text-[15px] text-ink-2">Stakes went back to the players. Nothing left to do here.</p>);

  if (d.status === "ACTIVE") {
    if (refundable)
      return panel(
        "Refund both stakes",
        <>
          <p className="text-[14px] text-ink-2">Prices stayed unavailable through the grace period, so the duel can be refunded.</p>
          {needWallet ?? <Button className="w-full" disabled={tx.busy} onClick={() => tx.refundDuel(d.id)}>Refund duel</Button>}
        </>,
      );
    if (d.settleable)
      return panel(
        "Flag down: ready to settle",
        <>
          <p className="text-[14px] text-ink-2 leading-relaxed">
            {keeper.data?.keeper.enabled
              ? "The clock has run out. The keeper bot settles within about 20 seconds, or anyone can settle it now."
              : "The clock has run out. No keeper bot is running on this server, so someone has to settle it: either player, or anyone else. It costs only gas."}{" "}
            The contract reads the end prices itself and pays out.
          </p>
          <SettlePreview d={d} />
          {prices.data?.joinable === false && <Notice tone="warn">Feeds are stale. Settlement waits for fresh prices.</Notice>}
          {needWallet ?? <Button className="w-full" disabled={tx.busy} onClick={() => tx.settleDuel(d.id)}>Settle now and pay out</Button>}
        </>,
      );
    return panel(
      "On the clock",
      <>
        <p className="text-[14px] text-ink-2">Time left until the bell</p>
        <p className="font-mono text-[34px] font-semibold tabular-nums leading-none">
          {d.endTime ? <ClockText to={d.endTime} /> : "—"}
        </p>
        <p className="text-[13px] text-ink-3">Ends {dt(d.endTime)}. Leader: {d.live?.leader === "creator" ? "White" : d.live?.leader === "opponent" ? "Black" : "level"}.</p>
      </>,
    );
  }

  // OPEN
  if (!windowOpen)
    return panel(
      "Join window closed",
      <>
        <p className="text-[14px] text-ink-2">Nobody joined in time. Anyone can cancel to refund White in full.</p>
        {needWallet ?? <Button className="w-full" disabled={tx.busy} onClick={() => tx.cancelDuel(d.id)}>Cancel and refund White</Button>}
      </>,
    );

  if (isCreator)
    return panel(
      "Waiting for a challenger",
      <>
        <p className="text-[14px] text-ink-2 leading-relaxed">
          Your duel is posted in the arena and stays open until someone joins. Anyone can accept it with their own basket and a
          matching stake; send them the link.
        </p>
        <CopyLink path={`/duels/${d.id}`} className="w-full" />
        <Button variant="ghost" className="w-full" disabled={tx.busy} onClick={() => tx.cancelDuel(d.id)}>Cancel and refund my stake</Button>
      </>,
    );

  const issue = basketIssue(picks) ?? (balance != null && stakeRaw > balance ? "Your USDC balance is below the stake." : null);
  return (
    <>
      {panel(
        "Join as Black",
        <>
          <p className="text-[14px] text-ink-2 leading-relaxed">
            Match {usdc(d.stakeUsdc)} with your own basket. Start prices for both baskets lock in the same transaction, and the {duration(d.durationSec)} clock starts.
          </p>
          {prices.data?.joinable === false && <Notice tone="warn">Feeds are stale (US markets closed). Joining reverts until prices refresh.</Notice>}
          {needWallet ??
            (!joining ? (
              <Button className="w-full" onClick={() => setJoining(true)}>Build my basket</Button>
            ) : (
              <>
                <Button className="w-full" disabled={!!issue || tx.busy} onClick={() => tx.joinDuel(d.id, picks.map((p) => ({ token: p.token, weightBps: p.weightBps })), stakeRaw)}>
                  {tx.busy ? "Working…" : `Join and stake ${usdc(d.stakeUsdc)}`}
                </Button>
                {issue && <p className="text-[13px] text-ink-2">{issue}</p>}
              </>
            ))}
        </>,
      )}
      {joining && isConnected && (
        <div className="lg:fixed lg:inset-0 lg:z-40 lg:bg-ink/30 lg:flex lg:items-start lg:justify-center lg:overflow-y-auto lg:py-16" onClick={(e) => e.target === e.currentTarget && setJoining(false)}>
          <div className="bg-ground border border-ink p-5 sm:p-8 w-full lg:max-w-[1100px]" role="dialog" aria-label="Build your basket">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-[22px] font-bold inline-flex items-center gap-2"><PlayerMark side="black" /> Your basket as Black</h2>
              <Button variant="ghost" onClick={() => setJoining(false)}>Done</Button>
            </div>
            <BasketBuilder value={picks} onChange={setPicks} />
            <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-rule pt-5">
              <Button disabled={!!issue || tx.busy} onClick={async () => { await tx.joinDuel(d.id, picks.map((p) => ({ token: p.token, weightBps: p.weightBps })), stakeRaw); }}>
                {tx.busy ? "Working…" : `Join and stake ${usdc(d.stakeUsdc)}`}
              </Button>
              <span className="text-[13px] text-ink-2" aria-live="polite">{tx.busy ? stepCopy[tx.step] : issue ?? "Ready."}</span>
              {tx.error && <span className="text-[13px] text-loss">{tx.error}</span>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** What settling right now records, from the contract's own live math on the onchain feeds. */
function SettlePreview({ d }: { d: Duel }) {
  if (!d.live) return null;
  const { creatorReturnBps: w, opponentReturnBps: b } = d.live;
  const payout = d.potUsdc * (1 - d.feeBps / 10000);
  const text =
    w === b
      ? `Draw ½–½ at ${bps(w)} each: both ${usdc(d.stakeUsdc)} stakes go back, no fee.`
      : `${w > b ? "White" : "Black"} wins ${bps(Math.max(w, b))} to ${bps(Math.min(w, b))} and is paid ${usdc(payout)}.`;
  return (
    <div className="border border-rule bg-ground px-3 py-2.5 text-[13px] leading-relaxed">
      <span className="block text-ink-3">If settled now, onchain prices give:</span>
      <span className="font-semibold tabular-nums">{text}</span>
    </div>
  );
}

function ClockText({ to }: { to: number }) {
  const now = useNow();
  const s = Math.max(0, Math.floor(to - now / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return <span className="font-mono tabular-nums">{h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`}</span>;
}

function Details({ d }: { d: Duel }) {
  const rows: [string, React.ReactNode][] = [
    ["Created", dt(d.createdAt)],
    ["Clock started", dt(d.startTime)],
    ["Bell", dt(d.endTime)],
    ["White", <a key="w" href={explorerAddress(d.creator)} target="_blank" rel="noreferrer" className="font-mono text-ink">{shortAddr(d.creator)}</a>],
    ["Black", d.opponent ? <a key="b" href={explorerAddress(d.opponent)} target="_blank" rel="noreferrer" className="font-mono text-ink">{shortAddr(d.opponent)}</a> : "Seat open"],
  ];
  return (
    <dl className="text-[14px] tabular-nums">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 py-2 border-b border-rule">
          <dt className="text-ink-2">{k}</dt>
          <dd className="text-right">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
