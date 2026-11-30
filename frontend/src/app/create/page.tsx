"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { useAccount } from "wagmi";
import BasketBuilder, { basketIssue, type Pick } from "@/components/BasketBuilder";
import { WalletButton } from "@/components/Nav";
import { Button, ButtonLink, CopyLink, Notice, PageHead, PlayerMark, Wrap } from "@/components/ui";
import { IS_TESTNET, USDC_DECIMALS, explorerTx } from "@/lib/config";
import { duration as fmtDuration, usdc, weight } from "@/lib/format";
import { useApiConfig, usePrices } from "@/lib/hooks";
import { stepCopy, useDuelAction, useUsdc } from "@/lib/tx";

const STAKES = [5, 10, 25, 50, 100];
// Short clocks first: demos and quick games. Anything outside the contract's live limits is shown disabled.
const DURATIONS = [60, 120, 300, 900, 3600, 86400];
const UNITS = [
  { label: "seconds", sec: 1 },
  { label: "minutes", sec: 60 },
  { label: "hours", sec: 3600 },
  { label: "days", sec: 86400 },
];
// No join deadline to pick: a duel stays open until someone joins, up to the contract's maximum window.
const FALLBACK_JOIN_WINDOW = 7 * 86400;

/** Presets plus a free "Custom" length, both checked against the contract's live min / max clock. */
function ClockPicker({
  value,
  onChange,
  allowed,
  limits,
  note,
}: {
  value: number;
  onChange: (v: number) => void;
  allowed: (v: number) => boolean;
  limits?: { minDurationSec: number; maxDurationSec: number };
  note?: string | null;
}) {
  const isPreset = DURATIONS.includes(value);
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState("10");
  const [unit, setUnit] = useState(60);
  const customOn = custom || !isPreset;
  const apply = (a: string, u: number) => {
    const n = Number(a);
    onChange(n > 0 ? Math.round(n * u) : 0);
  };
  const customSec = Math.round(Number(amount) * unit);
  const customBad = customOn && amount !== "" && (!(customSec > 0) || !allowed(customSec));

  return (
    <fieldset>
      <legend className="text-[14px] font-semibold mb-2">Clock length</legend>
      <div className="flex flex-wrap gap-2">
        {DURATIONS.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={!customOn && value === o}
            disabled={!allowed(o)}
            onClick={() => {
              setCustom(false);
              onChange(o);
            }}
            className={`h-14 min-w-[76px] flex-col inline-flex items-center justify-center px-3.5 tabular-nums border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              !customOn && value === o ? "bg-ink text-paper border-ink" : "border-rule hover:border-ink"
            }`}
          >
            <span className="font-semibold text-[15px] leading-tight">{fmtDuration(o)}</span>
            <span className={`text-[12px] leading-tight ${!customOn && value === o ? "text-paper/75" : "text-ink-3"}`}>{o.toLocaleString("en-US")} s</span>
          </button>
        ))}
        <button
          type="button"
          aria-pressed={customOn}
          onClick={() => {
            setCustom(true);
            apply(amount, unit);
          }}
          className={`h-14 min-w-[76px] inline-flex items-center justify-center px-4 text-[15px] font-semibold border transition-colors ${
            customOn ? "bg-ink text-paper border-ink" : "border-rule hover:border-ink"
          }`}
        >
          Custom
        </button>
      </div>

      {customOn && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor="clock-amount" className="sr-only">
            Clock length amount
          </label>
          <input
            id="clock-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              const v = e.target.value.replace(/[^0-9.]/g, "");
              setAmount(v);
              apply(v, unit);
            }}
            className={`h-11 w-28 px-3 border bg-paper text-[15px] tabular-nums outline-none ${customBad ? "border-loss" : "border-rule focus:border-ink"}`}
          />
          <label htmlFor="clock-unit" className="sr-only">
            Unit
          </label>
          <select
            id="clock-unit"
            value={unit}
            onChange={(e) => {
              const u = Number(e.target.value);
              setUnit(u);
              apply(amount, u);
            }}
            className="h-11 px-3 border border-rule bg-paper text-[15px] focus:border-ink outline-none"
          >
            {UNITS.map((u) => (
              <option key={u.sec} value={u.sec}>
                {u.label}
              </option>
            ))}
          </select>
          <span className={`text-[13px] tabular-nums ${customBad ? "text-loss" : "text-ink-2"}`}>
            {customSec > 0 ? `= ${fmtDuration(customSec)} (${customSec.toLocaleString("en-US")} s)` : "Enter a length"}
          </span>
        </div>
      )}

      <p className="mt-2 text-[13px] text-ink-3">
        {limits ? `Any length from ${fmtDuration(limits.minDurationSec)} to ${fmtDuration(limits.maxDurationSec)}.` : ""} {note ?? ""}
      </p>
    </fieldset>
  );
}

export default function CreatePage() {
  const { isConnected } = useAccount();
  const cfg = useApiConfig();
  const prices = usePrices();
  const { balance } = useUsdc();
  const tx = useDuelAction();

  const [picks, setPicks] = useState<Pick[]>([]);
  const [stake, setStake] = useState("10");
  const [dur, setDur] = useState(300);
  const [createdId, setCreatedId] = useState<number | null>(null);

  const limits = cfg.data?.limits;
  const feeBps = cfg.data?.feeBps ?? 200;
  const durOk = (d: number) => !limits || (d >= limits.minDurationSec && d <= limits.maxDurationSec);
  const win = limits?.maxJoinWindowSec ?? FALLBACK_JOIN_WINDOW;
  const durNote =
    limits && DURATIONS.some((d) => d < limits.minDurationSec)
      ? `Shorter clocks are locked: the contract owner must lower the minimum once (backend: npm run set-limits -- --execute).`
      : null;

  // Keep the selection valid once the live limits arrive.
  useEffect(() => {
    if (!limits) return;
    if (!durOk(dur)) setDur(DURATIONS.find(durOk) ?? dur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limits]);

  const stakeNum = Number(stake);
  let stakeRaw = 0n;
  try {
    stakeRaw = stake ? parseUnits(stake, USDC_DECIMALS) : 0n;
  } catch {
    stakeRaw = 0n;
  }
  const minStake = limits?.minStakeUsdc ?? 1;
  const issue =
    basketIssue(picks) ??
    (!(stakeNum > 0) ? "Enter a stake." : stakeNum < minStake ? `Minimum stake is ${minStake} USDC.` : null) ??
    (balance != null && stakeRaw > balance ? "Your USDC balance is below the stake." : null) ??
    (!(dur > 0) || !Number.isInteger(dur)
      ? "Pick a clock length."
      : !durOk(dur)
        ? `Clock length must be between ${fmtDuration(limits!.minDurationSec)} and ${fmtDuration(limits!.maxDurationSec)}.`
        : null) ??
    (cfg.data?.paused ? "New duels are paused on the contract." : null);

  const winnerTakes = stakeNum * 2 * (1 - feeBps / 10000);

  const submit = async () => {
    const id = await tx.createDuel(
      picks.map((p) => ({ token: p.token, weightBps: p.weightBps })),
      stakeRaw,
      dur,
      win,
    );
    if (id !== undefined) setCreatedId(id ?? -1);
  };

  if (tx.step === "done") {
    return (
      <Wrap className="py-20 max-w-[720px]">
        <h1 className="wide text-[40px] font-bold leading-tight">Your duel is open.</h1>
        <p className="mt-4 text-[17px] text-ink-2 leading-relaxed">
          Your basket and {usdc(stakeNum, 0)} are in escrow. It stays open until someone joins; the moment a challenger joins, the clock
          runs for {fmtDuration(dur)}.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          {createdId != null && createdId >= 0 ? (
            <>
              <ButtonLink href={`/duels/${createdId}`}>Open duel #{createdId}</ButtonLink>
              <CopyLink path={`/duels/${createdId}`} />
            </>
          ) : (
            <ButtonLink href="/profile">See my duels</ButtonLink>
          )}
          {tx.hash && (
            <a href={explorerTx(tx.hash)} target="_blank" rel="noreferrer" className="h-11 inline-flex items-center px-2 text-[15px] text-ink">
              View transaction
            </a>
          )}
        </div>
      </Wrap>
    );
  }

  return (
    <>
      <PageHead
        title="Create a duel"
        lede="You play White. Lock a basket and a stake; anyone can accept with their own basket and a matching stake."
      />
      <Wrap className="pt-10 grid gap-12 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-14 min-w-0">
          <section aria-labelledby="basket-h">
            <h2 id="basket-h" className="text-[22px] font-bold mb-1">
              Your basket
            </h2>
            <p className="text-[15px] text-ink-2 mb-6">3 to 8 stocks. Weights must add up to exactly 100%.</p>
            <BasketBuilder value={picks} onChange={setPicks} />
          </section>

          <section aria-labelledby="terms-h" className="flex flex-col gap-7">
            <div>
              <h2 id="terms-h" className="text-[22px] font-bold mb-1">
                Terms
              </h2>
              <p className="text-[15px] text-ink-2">The challenger matches your stake exactly.</p>
            </div>
            <div>
              <label htmlFor="stake" className="text-[14px] font-semibold block mb-2">
                Stake per player
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <span className="relative">
                  <input
                    id="stake"
                    inputMode="decimal"
                    value={stake}
                    onChange={(e) => setStake(e.target.value.replace(/[^0-9.]/g, ""))}
                    className="h-10 w-32 pl-3 pr-14 border border-rule bg-paper text-[15px] tabular-nums focus:border-ink outline-none"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-3">USDC</span>
                </span>
                {STAKES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStake(String(s))}
                    className={`h-10 px-3 text-[14px] tabular-nums border ${Number(stake) === s ? "bg-ink text-paper border-ink" : "border-rule hover:border-ink"}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[13px] text-ink-3 tabular-nums">
                Minimum {minStake} USDC
                {balance != null && ` · Balance ${Number(formatUnits(balance, USDC_DECIMALS)).toFixed(2)} USDC`}
                {IS_TESTNET && (
                  <>
                    {" · "}
                    <a href="https://faucet.circle.com" target="_blank" rel="noreferrer" className="text-ink-2">
                      Get test USDC
                    </a>
                  </>
                )}
              </p>
            </div>
            <ClockPicker value={dur} onChange={setDur} allowed={durOk} limits={limits} note={durNote} />
          </section>
        </div>

        {/* Summary */}
        <aside className="xl:sticky xl:top-24 self-start border border-ink bg-paper" aria-label="Duel summary">
          <div className="p-5 border-b border-rule flex items-center justify-between">
            <span className="text-[15px] font-semibold inline-flex items-center gap-2">
              <PlayerMark side="white" /> White&rsquo;s ticket
            </span>
            <span className="text-[12px] text-ink-3">{picks.length} stocks</span>
          </div>
          <ol className="px-5 py-3 border-b border-rule min-h-[64px]">
            {picks.length === 0 && <li className="text-[14px] text-ink-3 py-2">No stocks picked yet.</li>}
            {[...picks]
              .sort((a, b) => b.weightBps - a.weightBps)
              .map((p, i) => (
                <li key={p.symbol} className="flex justify-between py-1 text-[14px] tabular-nums">
                  <span>
                    <span className="text-ink-3 mr-2">{i + 1}</span>
                    {p.symbol}
                  </span>
                  <span>{weight(p.weightBps)}</span>
                </li>
              ))}
          </ol>
          <dl className="px-5 py-3 text-[14px] tabular-nums border-b border-rule">
            {[
              ["Your stake", usdc(stakeNum || 0)],
              ["Challenger's stake", usdc(stakeNum || 0)],
              ["Pot (both stakes)", usdc((stakeNum || 0) * 2)],
              [`Fee (${(feeBps / 100).toFixed(0)}% of pot)`, `− ${usdc(((stakeNum || 0) * 2 * feeBps) / 10000)}`],
              ["Winner receives", `${usdc(winnerTakes || 0)} (+${usdc((winnerTakes || 0) - (stakeNum || 0))})`],
              ["Draw", "Both stakes refunded"],
              ["Clock", fmtDuration(dur)],
              ["Open to join", "Until someone joins"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1.5 gap-4">
                <dt className="text-ink-2">{k}</dt>
                <dd className="font-medium text-right">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="p-5 flex flex-col gap-3">
            {prices.data?.joinable === false && (
              <Notice tone="warn">Feeds are stale right now. You can open a duel, but nobody can join until US markets reopen.</Notice>
            )}
            {!isConnected ? (
              <WalletButton full />
            ) : (
              <Button onClick={submit} disabled={!!issue || tx.busy} className="w-full h-12">
                {tx.busy ? "Working…" : `Lock basket and stake ${stakeNum ? usdc(stakeNum, 0) : ""}`}
              </Button>
            )}
            <p className="text-[13px] min-h-[20px] text-ink-2" aria-live="polite">
              {tx.busy ? stepCopy[tx.step] : issue && isConnected ? issue : "Two wallet prompts on the first stake: approve USDC, then create."}
            </p>
            {tx.error && <Notice tone="error">{tx.error}</Notice>}
            <p className="text-[12px] text-ink-3 leading-relaxed">
              You can cancel and get a full refund any time before someone joins. <Link href="/duels" className="text-ink-2">Browse open duels instead</Link>.
            </p>
          </div>
        </aside>
      </Wrap>
    </>
  );
}
