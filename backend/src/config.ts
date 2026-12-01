import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAddress, type Address, type Hex } from 'viem';

export type Network = 'base' | 'base-sepolia' | 'local';

const NETWORKS: Record<Network, { chainId: number; rpc: string; explorer: string }> = {
  base: { chainId: 8453, rpc: 'https://mainnet.base.org', explorer: 'https://basescan.org' },
  'base-sepolia': { chainId: 84532, rpc: 'https://sepolia.base.org', explorer: 'https://sepolia.basescan.org' },
  local: { chainId: 31337, rpc: 'http://127.0.0.1:8545', explorer: '' },
};

/** Shape of contracts/deployments/<chainId>.json written by script/Deploy.s.sol. */
export interface Deployment {
  chainId: number;
  startBlock: number;
  owner: Address;
  stakeToken: Address;
  indexRegistry: Address;
  indexDuel: Address;
  duelRegistry: Address;
}

function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

function envInt(name: string, fallback: number): number {
  const v = env(name);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number, got "${v}"`);
  return n;
}

function envBool(name: string, fallback: boolean): boolean {
  const v = env(name);
  return v === undefined ? fallback : /^(1|true|yes|on)$/i.test(v);
}

function loadDeployment(chainId: number): Deployment {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file =
    env('DEPLOYMENT_FILE') ?? path.resolve(here, '..', '..', 'contracts', 'deployments', `${chainId}.json`);

  let d: Partial<Deployment> = {};
  if (fs.existsSync(file)) {
    d = JSON.parse(fs.readFileSync(file, 'utf8')) as Deployment;
  }
  // Explicit env addresses override the deployment file.
  const pick = (key: string, fromFile?: string) => {
    const v = env(key) ?? fromFile;
    if (!v) throw new Error(`No ${key}: set it in .env or deploy contracts to produce ${file}`);
    return getAddress(v);
  };
  return {
    chainId,
    startBlock: envInt('START_BLOCK', d.startBlock ?? 0),
    owner: d.owner ?? ('0x0000000000000000000000000000000000000000' as Address),
    stakeToken: pick('STAKE_TOKEN_ADDRESS', d.stakeToken),
    indexRegistry: pick('INDEX_REGISTRY_ADDRESS', d.indexRegistry),
    indexDuel: pick('INDEX_DUEL_ADDRESS', d.indexDuel),
    duelRegistry: pick('DUEL_REGISTRY_ADDRESS', d.duelRegistry),
  };
}

const network = (env('NETWORK') ?? 'base-sepolia') as Network;
if (!(network in NETWORKS)) throw new Error(`NETWORK must be one of ${Object.keys(NETWORKS).join(', ')}`);
const net = NETWORKS[network];

/**
 * Accepts a key with or without 0x, and tolerates surrounding quotes or spaces (common when pasting into
 * a host's env editor). An invalid key disables the keeper/relayer with a clear log line instead of
 * crashing the whole API on boot. The key itself is never logged.
 */
function readPrivateKey(name: string): Hex | undefined {
  const raw = env(name);
  if (!raw) return undefined;
  const v = raw.trim().replace(/^['"]|['"]$/g, '').trim();
  const hex = v.startsWith('0x') || v.startsWith('0X') ? v.slice(2) : v;
  if (/^[0-9a-fA-F]{64}$/.test(hex)) return `0x${hex}` as Hex;
  console.error(
    `[config] ${name} is set but is not a valid private key (expected 0x + 64 hex characters, got ${v.length} characters). ` +
      `Keeper and relayer stay OFF until it is fixed.`,
  );
  return undefined;
}

const keeperKey = readPrivateKey('KEEPER_PRIVATE_KEY');
const deployment = loadDeployment(net.chainId);

export const config = {
  port: envInt('PORT', 3001),
  corsOrigin: env('CORS_ORIGIN') ?? '*',
  adminApiToken: env('ADMIN_API_TOKEN'),

  network,
  chainId: net.chainId,
  rpcUrl: env('RPC_URL') ?? net.rpc,
  explorer: net.explorer,
  deployment,

  /** Max block range per eth_getLogs call — public Base RPCs reject large ranges. */
  logChunkSize: BigInt(envInt('LOG_CHUNK_SIZE', 2_000)),
  indexerPollMs: envInt('INDEXER_POLL_MS', 15_000),
  cacheDir: env('CACHE_DIR') ?? path.resolve('.cache'),

  priceCacheMs: envInt('PRICE_CACHE_MS', 8_000),
  coinbaseApi: env('COINBASE_TS_API') ?? 'https://api.coinbase.com/v1/tokenized-stocks',

  keeperKey,
  keeperEnabled: envBool('KEEPER_ENABLED', Boolean(keeperKey)),
  keeperPollMs: envInt('KEEPER_POLL_MS', 20_000),
  /**
   * Off by default: a player settles their own duel. The keeper still refunds duels nobody settled
   * within the grace period and cancels unjoined ones. Set KEEPER_AUTO_SETTLE=true to settle at the bell.
   */
  keeperAutoSettle: envBool('KEEPER_AUTO_SETTLE', false),
  /** Also cancel OPEN duels past their join window (refunds the creator). */
  keeperCancelExpired: envBool('KEEPER_CANCEL_EXPIRED', true),

  /**
   * NAV relayer: posts the Coinbase API's nav_price / multiplier / nav_price_updated_at into the
   * NavRelayFeed contracts that the registry uses on chains without Coinbase's native NAV feeds
   * (Base Sepolia). On Base mainnet the registry reads Chainlink directly and this stays off.
   */
  relayerEnabled: envBool('RELAYER_ENABLED', net.chainId !== 8453 && Boolean(keeperKey)),
  relayerPollMs: envInt('RELAYER_POLL_MS', 60_000),
  /**
   * Testnet only. `nav` (default) relays Coinbase's NAV, which moves only when a new NAV prints.
   * `market` relays the live market price of stocks in duels being watched, so short demo duels
   * actually move and settle on real price changes. Never used on mainnet.
   */
  relaySource: (net.chainId !== 8453 && env('RELAY_SOURCE') === 'market' ? 'market' : 'nav') as 'nav' | 'market',
  /** Max token-price move per relayed round, set on newly deployed relay feeds (bps). */
  relayMaxDeviationBps: envInt('RELAY_MAX_DEVIATION_BPS', 2_500),
} as const;

export type Config = typeof config;
