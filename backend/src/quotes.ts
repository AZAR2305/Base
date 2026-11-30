/**
 * Live market quotes for the duel screen (indicative only).
 *
 * Settlement never reads these: the contract settles on Chainlink NAV × B20 multiplier. NAV moves only
 * when Coinbase publishes a new value, so a duel can look flat for minutes. This service pulls the
 * underlying equities' live market price (Yahoo Finance 1-minute chart, pre/post market included) so the
 * UI can show the race tick by tick, clearly labelled as market-indicative.
 *
 * Yahoo has no keyed batch endpoint, so symbols are polled one request at a time, round-robin, with the
 * symbols of duels someone is watching first. Two requests per second keeps a 7-stock duel refreshing
 * roughly every 3–4 s without tripping rate limits.
 */
import { getAssets } from './prices.js';

const UA = 'Mozilla/5.0 (compatible; StockDuel/0.1)';
const PER_TICK = 2;
const TICK_MS = 1_000;
const INTEREST_TTL_MS = 30_000;
const IDLE_REFRESH_MS = 30_000;

/** Tokenized symbol → exchange ticker. Assets without a listed underlying (SPCXc) are omitted. */
const TICKER: Record<string, string> = {
  AAPLc: 'AAPL',
  MSFTc: 'MSFT',
  NVDAc: 'NVDA',
  GOOGLc: 'GOOGL',
  AMZNc: 'AMZN',
  METAc: 'META',
  TSLAc: 'TSLA',
  MSTRc: 'MSTR',
  SNDKc: 'SNDK',
};

export type MarketState = 'pre' | 'regular' | 'post' | 'closed';

interface SymbolQuotes {
  /** Latest traded price (the in-progress 1-minute candle's close). */
  price: number;
  /** ms of the candle the price came from. */
  ts: number;
  fetchedAt: number;
  marketState: MarketState;
  /** 1-minute candles for today's session (ms, price). */
  candles: { t: number; p: number }[];
}

const quotes = new Map<string, SymbolQuotes>();
const interest = new Map<string, number>();
let rr = 0;
let backoffUntil = 0;
let lastError: string | null = null;

export const hasLiveQuote = (symbol: string) => symbol in TICKER;

/** Mark symbols as watched so the poller refreshes them first. */
export function watch(symbols: string[]): void {
  const until = Date.now() + INTEREST_TTL_MS;
  for (const s of symbols) if (TICKER[s]) interest.set(s, until);
}

function marketStateOf(meta: { currentTradingPeriod?: Record<string, { start: number; end: number }> }): MarketState {
  const p = meta.currentTradingPeriod;
  const now = Date.now() / 1000;
  if (!p) return 'closed';
  if (now >= p.regular.start && now < p.regular.end) return 'regular';
  if (now >= p.pre.start && now < p.pre.end) return 'pre';
  if (now >= p.post.start && now < p.post.end) return 'post';
  return 'closed';
}

async function fetchSymbol(symbol: string): Promise<void> {
  const ticker = TICKER[symbol];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?interval=1m&range=1d&includePrePost=true`;
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(6_000) });
  if (res.status === 429) {
    backoffUntil = Date.now() + 15_000;
    throw new Error('rate limited by Yahoo');
  }
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status} for ${ticker}`);
  const body = (await res.json()) as {
    chart?: { result?: { meta: Record<string, unknown>; timestamp?: number[]; indicators: { quote: { close: (number | null)[] }[] } }[] };
  };
  const r = body.chart?.result?.[0];
  if (!r) throw new Error(`no chart for ${ticker}`);
  const ts = r.timestamp ?? [];
  const close = r.indicators.quote[0]?.close ?? [];
  const candles: { t: number; p: number }[] = [];
  for (let i = 0; i < ts.length; i++) if (close[i] != null && close[i]! > 0) candles.push({ t: ts[i] * 1000, p: close[i]! });
  const meta = r.meta as { regularMarketPrice?: number; regularMarketTime?: number; currentTradingPeriod?: Record<string, { start: number; end: number }> };
  const last = candles[candles.length - 1];
  const price = last?.p ?? meta.regularMarketPrice;
  if (!price) throw new Error(`no price for ${ticker}`);
  quotes.set(symbol, {
    price,
    ts: last?.t ?? (meta.regularMarketTime ?? 0) * 1000,
    fetchedAt: Date.now(),
    marketState: marketStateOf(meta),
    candles,
  });
}

function nextBatch(): string[] {
  const now = Date.now();
  for (const [s, until] of interest) if (until < now) interest.delete(s);
  const watched = [...interest.keys()];
  // Nothing watched: keep every symbol warm, but slowly.
  const pool = watched.length
    ? watched
    : Object.keys(TICKER).filter((s) => now - (quotes.get(s)?.fetchedAt ?? 0) > IDLE_REFRESH_MS);
  if (!pool.length) return [];
  const out: string[] = [];
  for (let i = 0; i < Math.min(PER_TICK, pool.length); i++) out.push(pool[(rr + i) % pool.length]);
  rr = (rr + out.length) % Math.max(1, pool.length);
  return out;
}

export function startQuotes(): void {
  const tick = async () => {
    if (Date.now() < backoffUntil) return;
    await Promise.all(
      nextBatch().map((s) =>
        fetchSymbol(s).then(
          () => (lastError = null),
          (e: Error) => (lastError = e.message),
        ),
      ),
    );
  };
  setInterval(() => void tick(), TICK_MS);
  void tick();
  // Warm the catalog symbols once at startup so the first duel view isn't empty.
  void getAssets().catch(() => undefined);
}

/** Price at or just before `tMs` from today's candles (null if the session doesn't reach back that far). */
function priceAt(q: SymbolQuotes, tMs: number): number | null {
  let p: number | null = null;
  for (const c of q.candles) {
    if (c.t <= tMs) p = c.p;
    else break;
  }
  return p;
}

export interface LiveLeg {
  symbol: string;
  weightBps: number;
  /** Market price at the duel's start minute. */
  base: number | null;
  price: number | null;
  moveBps: number | null;
  quoteTs: number | null;
}

/** Weighted return in bps, the same formula the contract uses: Σ w · (now / start − 1). */
function weighted(legs: LiveLeg[]): number | null {
  if (legs.some((l) => l.moveBps == null && TICKER[l.symbol])) return null;
  let acc = 0;
  let w = 0;
  for (const l of legs) {
    if (l.moveBps == null) continue; // unlisted underlying: counts as flat
    acc += (l.weightBps / 10_000) * l.moveBps;
    w += l.weightBps;
  }
  return w ? Math.round(acc) : null;
}

export function liveLegs(legs: { symbol: string; weightBps: number }[], startMs: number, endMs = Infinity): LiveLeg[] {
  const ended = endMs < Date.now();
  return legs.map((l) => {
    const q = quotes.get(l.symbol);
    const base = q ? (priceAt(q, startMs) ?? q.candles[0]?.p ?? null) : null;
    // After the bell the race is frozen at the bell's price, not whatever the market does next.
    const price = q ? (ended ? (priceAt(q, endMs) ?? q.price) : q.price) : null;
    return {
      symbol: l.symbol,
      weightBps: l.weightBps,
      base,
      price,
      moveBps: base && price ? Math.round((price / base - 1) * 10_000) : null,
      quoteTs: q?.ts ?? null,
    };
  });
}

export function liveReturn(legs: LiveLeg[]): number | null {
  return weighted(legs);
}

/** Per-minute weighted-return series between start and now, from the cached candles. */
export function liveSeries(
  white: { symbol: string; weightBps: number }[],
  black: { symbol: string; weightBps: number }[],
  startMs: number,
  endMs: number,
): { t: number; creatorReturnBps: number; opponentReturnBps: number }[] {
  const times = new Set<number>();
  for (const l of [...white, ...black]) for (const c of quotes.get(l.symbol)?.candles ?? []) if (c.t >= startMs && c.t <= endMs) times.add(c.t);
  const ret = (legs: { symbol: string; weightBps: number }[], t: number) => {
    let acc = 0;
    for (const l of legs) {
      const q = quotes.get(l.symbol);
      if (!q) continue;
      const b = priceAt(q, startMs) ?? q.candles[0]?.p;
      const p = priceAt(q, t);
      if (b && p) acc += (l.weightBps / 10_000) * ((p / b - 1) * 10_000);
    }
    return Math.round(acc);
  };
  return [{ t: startMs, creatorReturnBps: 0, opponentReturnBps: 0 }].concat(
    [...times].sort((a, b) => a - b).map((t) => ({ t, creatorReturnBps: ret(white, t), opponentReturnBps: ret(black, t) })),
  );
}

/** Today's 1-minute candles since `fromMs` for each symbol (for the landing page's replayed race). */
export function candlesSince(symbols: string[], fromMs: number): Record<string, { t: number; p: number }[]> {
  const out: Record<string, { t: number; p: number }[]> = {};
  for (const s of symbols) {
    const q = quotes.get(s);
    if (!q) continue;
    // Include the last candle before the window so every symbol has a starting price.
    const i = q.candles.findIndex((c) => c.t >= fromMs);
    const start = i > 0 ? i - 1 : 0;
    out[s] = i === -1 ? q.candles.slice(-1) : q.candles.slice(start);
    // Append the live price so the series ends at "now", not at the last full minute.
    if (out[s].length && q.ts > out[s][out[s].length - 1].t) out[s].push({ t: q.ts, p: q.price });
  }
  return out;
}

/** Latest quote if fetched within `maxAgeMs`, for the testnet market relay. */
export function freshQuote(symbol: string, maxAgeMs = 30_000): { price: number; fetchedAt: number } | null {
  const q = quotes.get(symbol);
  return q && Date.now() - q.fetchedAt <= maxAgeMs ? { price: q.price, fetchedAt: q.fetchedAt } : null;
}

export const watchedSymbols = () => [...interest.entries()].filter(([, until]) => until > Date.now()).map(([s]) => s);

export function quotesStatus() {
  const states = new Set([...quotes.values()].map((q) => q.marketState));
  return {
    source: 'yahoo-finance-1m',
    symbols: quotes.size,
    marketState: (states.has('regular') ? 'regular' : states.has('pre') ? 'pre' : states.has('post') ? 'post' : 'closed') as MarketState,
    lastError,
    watched: [...interest.keys()],
  };
}

export function quoteTable() {
  return Object.fromEntries([...quotes].map(([s, q]) => [s, { price: q.price, ts: q.ts, fetchedAt: q.fetchedAt, marketState: q.marketState }]));
}
