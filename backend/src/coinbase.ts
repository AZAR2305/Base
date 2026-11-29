/**
 * Coinbase Tokenized Stocks API client (public, read-only, no key).
 *   https://api.coinbase.com/v1/tokenized-stocks
 *
 * Backend-only by design: CORS support isn't documented, so the frontend never calls this directly.
 *
 * Response shapes (verified against the live API, 2026-11-29):
 *   GET /           -> { tokens: TokenRecord[], next_page_token?: string }
 *   GET /nav-feeds  -> { nav_feeds: { contract_address, nav_feed_address }[] }
 *   GET /chains     -> { chains: { chain_id, chain, policy_registry_address, ... }[] }
 *   errors          -> { code, message }  (code is a service code: 3 bad input, 5 not found, 14 unavailable)
 *
 * Fields at their default value are omitted — a missing `nav_price` is never a usable price.
 */
import { getAddress, type Address } from 'viem';
import { config } from './config.js';

export interface TokenRecord {
  contract_address: string;
  symbol: string;
  name?: string;
  decimals?: number;
  icon_url?: string;
  total_supply?: number;
  isin?: string;
  adgm_isin?: string;
  /** Already divided out of its onchain WAD form: 1 = no adjustment. Missing = default (1). */
  multiplier?: number;
  paused_features?: unknown;
  /** Underlying equity NAV from the Chainlink feed — NOT the token price on its own. */
  nav_price?: number;
  nav_price_updated_at?: string;
  description?: string;
  first_mint_date?: string;
}

export interface ChainInfo {
  chain_id: string;
  chain: string;
  policy_registry_address?: string;
  token_supply_manager_address?: string;
  token_factory_address?: string;
}

export class CoinbaseApiError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly serviceCode?: number,
  ) {
    super(message);
    this.name = 'CoinbaseApiError';
  }
}

async function getJson<T>(path: string, params?: Record<string, string>): Promise<T> {
  const url = new URL(config.coinbaseApi + path);
  for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);

  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json' } });
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new CoinbaseApiError(`Non-JSON response from ${url.pathname}: ${text.slice(0, 120)}`, res.status);
  }
  if (!res.ok) {
    const { code, message } = (body ?? {}) as { code?: number; message?: string };
    throw new CoinbaseApiError(message ?? `HTTP ${res.status}`, res.status, code);
  }
  return body as T;
}

/**
 * Full token catalog. Always walks every page via `page_token` — a client that reads only the first
 * response silently misses listings. `page_size` / `include_zero_supply` stay identical across pages.
 */
export async function fetchAllTokens(opts: { includeZeroSupply?: boolean } = {}): Promise<TokenRecord[]> {
  const params = {
    page_size: '500',
    include_zero_supply: String(opts.includeZeroSupply ?? false),
  };
  const tokens: TokenRecord[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const body = await getJson<{ tokens?: TokenRecord[]; next_page_token?: string }>(
      '',
      pageToken ? { ...params, page_token: pageToken } : params,
    );
    tokens.push(...(body.tokens ?? []));
    pageToken = body.next_page_token || undefined;
    if (++pages > 100) throw new Error('Coinbase API pagination did not terminate');
  } while (pageToken);
  return tokens;
}

/** Token address (checksummed) -> Chainlink NAV feed address. */
export async function fetchNavFeeds(): Promise<Map<Address, Address>> {
  const body = await getJson<{ nav_feeds?: { contract_address: string; nav_feed_address: string }[] }>(
    '/nav-feeds',
  );
  const map = new Map<Address, Address>();
  for (const f of body.nav_feeds ?? []) {
    map.set(getAddress(f.contract_address), getAddress(f.nav_feed_address));
  }
  return map;
}

/** Protocol addresses per chain. Read live — precompile addresses can change. */
export async function fetchChains(): Promise<ChainInfo[]> {
  const body = await getJson<{ chains?: ChainInfo[] }>('/chains');
  return body.chains ?? [];
}

/** Token price = nav_price x multiplier (multiplier already de-WAD'ed). Null when nav_price is absent. */
export function apiTokenPrice(t: TokenRecord): number | null {
  if (typeof t.nav_price !== 'number' || !(t.nav_price > 0)) return null;
  return t.nav_price * (t.multiplier ?? 1);
}

// ── Short-lived catalog cache (metadata + display fallback) ───────────────────

const CATALOG_TTL_MS = 60_000;
export interface Catalog {
  at: number;
  bySymbol: Map<string, TokenRecord>;
  byAddress: Map<string, TokenRecord>;
}
let catalog: Catalog | null = null;
let inflight: Promise<Catalog> | null = null;

export async function getCatalog(): Promise<Catalog> {
  if (catalog && Date.now() - catalog.at < CATALOG_TTL_MS) return catalog;
  inflight ??= fetchAllTokens()
    .then((tokens) => {
      const next: Catalog = {
        at: Date.now(),
        bySymbol: new Map(tokens.map((t) => [t.symbol, t])),
        byAddress: new Map(tokens.map((t) => [t.contract_address.toLowerCase(), t])),
      };
      catalog = next;
      return next;
    })
    .finally(() => {
      inflight = null;
    });
  try {
    return await inflight;
  } catch (err) {
    if (catalog) return catalog; // serve stale metadata rather than fail
    throw err;
  }
}
