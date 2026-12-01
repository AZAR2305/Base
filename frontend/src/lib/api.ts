import { API_URL } from "./config";

/* ── Response shapes, mirrored from docs/INTEGRATION.md ─────────────────────── */

export type DuelStatus = "OPEN" | "ACTIVE" | "SETTLED" | "CANCELLED" | "REFUNDED";

export interface ApiConfig {
  chainId: number;
  contracts: { indexDuel: string; indexRegistry: string; duelRegistry: string; stakeToken: string };
  duelCount: number;
  feeBps: number;
  paused: boolean;
  explorer: string;
  limits: {
    minStakeUsdc: number;
    minDurationSec: number;
    maxDurationSec: number;
    maxJoinWindowSec: number;
    settlementGracePeriodSec: number;
  };
}

export interface Asset {
  symbol: string;
  token: `0x${string}`;
  feed: string;
  feedDecimals: number;
  tier: number;
  active: boolean;
  maxStaleness: number;
  multiplierSource: string;
  relayed: boolean;
  name?: string;
  logoUrl?: string;
  isin?: string;
}

export interface AssetPrice {
  symbol: string;
  token: string;
  price: number;
  priceWad: string;
  navPrice: number;
  multiplier: number;
  updatedAt: number;
  stale: boolean;
  source: string;
}

export interface PricesResponse {
  prices: Record<string, number>;
  assets: AssetPrice[];
  blockNumber: string;
  cachedAt: number;
  anyStale: boolean;
  joinable?: boolean;
}

export interface Leg {
  symbol: string;
  token: string;
  weightBps: number;
  startPrice: number | null;
  endPrice: number | null;
  currentPrice: number | null;
}

export interface Duel {
  id: number;
  status: DuelStatus;
  statusCode: number;
  creator: string;
  opponent: string | null;
  winner: string | null;
  isDraw: boolean;
  stake: string;
  stakeUsdc: number;
  potUsdc: number;
  feeBps: number;
  durationSec: number;
  createdAt: number;
  joinDeadline: number;
  startTime: number | null;
  endTime: number | null;
  creatorIndex: Leg[];
  opponentIndex: Leg[];
  creatorReturnBps: number | null;
  opponentReturnBps: number | null;
  live?: {
    creatorReturnBps: number;
    opponentReturnBps: number;
    leader: "creator" | "opponent" | "tie";
    pricesStale: boolean;
    asOf: number;
  };
  settleable: boolean;
}

export interface HistoryPoint {
  t: number;
  creatorReturnBps: number;
  opponentReturnBps: number;
  stale?: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  address: string;
  duels: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  totalReturnBps: number;
  avgReturnBps: number;
  bestReturnBps: number;
  streak: number;
  bestWinStreak: number;
  volumeUsdc: number;
  pnlUsdc: number;
  lastPlayedAt: number;
}

export interface ActivityItem {
  type: "created" | "joined" | "settled" | "cancelled" | "refunded";
  duelId: number;
  actor: string;
  blockNumber: string | number;
  txHash: string;
}

export interface LiveLeg {
  symbol: string;
  weightBps: number;
  base: number | null;
  price: number | null;
  moveBps: number | null;
  quoteTs: number | null;
}

/** Indicative live view from market quotes. Settlement still uses onchain NAV. */
export interface LiveView {
  duelId: number;
  status: DuelStatus;
  source: string;
  marketState: "pre" | "regular" | "post" | "closed";
  asOf?: number;
  creatorReturnBps?: number | null;
  opponentReturnBps?: number | null;
  legs?: { creator: LiveLeg[]; opponent: LiveLeg[] };
  nav?: { creatorReturnBps: number; opponentReturnBps: number } | null;
  series?: HistoryPoint[];
}

/* ── Fetch ─────────────────────────────────────────────────────────────────── */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  } catch {
    throw new ApiError(`Can't reach the Index Clash API at ${API_URL}. Start the backend with "npm run dev" in backend/.`);
  }
  const body = (await res.json().catch(() => null)) as ({ success?: boolean; error?: string } & T) | null;
  if (!res.ok || !body || body.success === false) {
    throw new ApiError(body?.error ?? `Request failed (${res.status})`, res.status);
  }
  return body as T;
}

export const api = {
  config: () => get<ApiConfig>("/api/config"),
  assets: () => get<{ assets: Asset[] }>("/api/assets").then((r) => r.assets),
  prices: () => get<PricesResponse>("/api/prices"),
  snapshot: () => get<PricesResponse>("/api/prices/snapshot"),
  duels: (status?: string, cursor?: number | null, limit = 20) => {
    const q = new URLSearchParams({ limit: String(limit) });
    if (status) q.set("status", status);
    if (cursor != null) q.set("cursor", String(cursor));
    return get<{ duels: Duel[]; nextCursor: number | null }>(`/api/duels?${q}`);
  },
  duel: (id: number | string) => get<Duel & { duel?: Duel }>(`/api/duels/${id}`).then((r) => (r.duel ?? r) as Duel),
  quotes: (symbols: string[]) =>
    get<{
      marketState: "pre" | "regular" | "post" | "closed";
      quotes: Record<string, { price: number; ts: number; fetchedAt: number; marketState: string }>;
    }>(`/api/quotes?symbols=${symbols.join(",")}`),
  quotesSeries: (symbols: string[], minutes = 60) =>
    get<{ from: number; marketState: "pre" | "regular" | "post" | "closed"; series: Record<string, { t: number; p: number }[]> }>(
      `/api/quotes/series?symbols=${symbols.join(",")}&minutes=${minutes}`,
    ),
  keeper: () =>
    get<{ keeper: { enabled: boolean; autoSettle?: boolean; pollMs: number }; relayer: { enabled: boolean; source?: "nav" | "market" } }>("/api/keeper"),
  live: (id: number | string, series = false) => get<LiveView>(`/api/duels/${id}/live${series ? "?series=1" : ""}`),
  history: (id: number | string) => get<{ duelId: number; status: DuelStatus; points: HistoryPoint[] }>(`/api/duels/${id}/history`),
  playerDuels: (address: string, offset = 0, limit = 50) =>
    get<{ duels: Duel[]; total: number }>(`/api/players/${address}/duels?offset=${offset}&limit=${limit}`),
  playerStats: (address: string) => get<{ stats: LeaderboardEntry | null }>(`/api/players/${address}/stats`).then((r) => r.stats),
  leaderboard: (limit = 50) => get<{ leaderboard: LeaderboardEntry[]; indexedToBlock: number }>(`/api/leaderboard?limit=${limit}`),
  activity: (limit = 20) => get<{ activity?: ActivityItem[]; events?: ActivityItem[] }>(`/api/activity?limit=${limit}`).then(
    (r) => r.activity ?? r.events ?? [],
  ),
};
