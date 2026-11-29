/**
 * Seed IndexRegistry with Coinbase B20 tokenized stocks.
 *
 *   npm run seed:registry                    # dry run: print the plan
 *   npm run seed:registry -- --execute       # send the transactions (REGISTRY_OWNER_KEY must own the registry)
 *   npm run seed:registry -- --all           # every token with a NAV feed, not just the 10 launch tickers
 *   npm run seed:registry -- --no-b20-check  # skip isB20() (anvil forks can't run Base's B20 precompiles)
 *
 * Everything is sourced live from the Coinbase Tokenized Stocks API — no addresses are hardcoded:
 *   tokens      GET /v1/tokenized-stocks?include_zero_supply=false   (all pages)
 *   NAV feeds   GET /v1/tokenized-stocks/nav-feeds
 *
 * Base mainnet (8453): lists each token against its real Coinbase Chainlink NAV feed, after checking
 *   B20Factory.isB20(token) and that the feed answers.
 * Other chains (Base Sepolia): those tokens and feeds don't exist there, so for each ticker it deploys a
 *   NavRelayFeed initialised with the live nav_price / multiplier / nav_price_updated_at, lists the real
 *   mainnet B20 address as the asset id against it, and sets the feed as the multiplier source. The
 *   backend relayer then keeps the feeds current.
 */
import 'dotenv/config';
import { createWalletClient, getAddress, http, parseUnits, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

import { config } from '../src/config.js';
import { chain, publicClient, contracts, txUrl } from '../src/chain.js';
import { fetchAllTokens, fetchNavFeeds, type TokenRecord } from '../src/coinbase.js';
import { aggregatorV3Abi, b20FactoryAbi } from '../src/abi/extra.js';
import { navRelayFeedAbi, navRelayFeedBytecode } from '../src/abi/index.js';

const LAUNCH_TICKERS = ['AAPLc', 'TSLAc', 'NVDAc', 'METAc', 'GOOGLc', 'AMZNc', 'MSFTc', 'MSTRc', 'SNDKc', 'SPCXc'];
/** 1 = mega cap, 2 = large cap, 3 = high-beta / thematic. Unlisted symbols default to 2. */
const TIERS: Record<string, number> = {
  AAPLc: 1, MSFTc: 1, NVDAc: 1, GOOGLc: 1, AMZNc: 1, METAc: 1,
  TSLAc: 2,
  MSTRc: 3, SNDKc: 3, SPCXc: 3,
};
const B20_FACTORY: Address = '0xB20f000000000000000000000000000000000000';
/** Covers a long weekend: equity NAV feeds go quiet outside US market hours. */
const MAX_STALENESS = Number(process.env.SEED_MAX_STALENESS || 4 * 24 * 3600);

const args = new Set(process.argv.slice(2));
const execute = args.has('--execute');
const all = args.has('--all');
const b20Check = !args.has('--no-b20-check');
const relayMode = config.chainId !== 8453;

interface PlanItem {
  token: Address;
  symbol: string;
  tier: number;
  /** Existing Chainlink feed (mainnet) — undefined in relay mode until deployed. */
  feed?: Address;
  rec: TokenRecord;
}

async function main() {
  console.log(`Network ${config.network} (chain ${config.chainId}) — registry ${config.deployment.indexRegistry}`);
  console.log(relayMode ? 'Mode: NAV relay (Coinbase NAV feeds are mainnet-only)' : 'Mode: Chainlink NAV feeds');

  const [tokens, feeds] = await Promise.all([fetchAllTokens({ includeZeroSupply: false }), fetchNavFeeds()]);
  console.log(`Coinbase API: ${tokens.length} tokens with supply, ${feeds.size} NAV feeds`);

  const candidates = tokens.filter(
    (t) => feeds.has(getAddress(t.contract_address)) && (all || LAUNCH_TICKERS.includes(t.symbol)),
  );
  if (!all) {
    const missing = LAUNCH_TICKERS.filter((s) => !candidates.some((c) => c.symbol === s));
    if (missing.length) console.warn(`⚠ No token/feed found for: ${missing.join(', ')}`);
  }

  const plan: PlanItem[] = [];
  for (const t of candidates) {
    const token = getAddress(t.contract_address);
    const label = `${t.symbol.padEnd(7)} ${token}`;

    const listed = await publicClient.readContract({ ...contracts.indexRegistry, functionName: 'isListed', args: [token] });
    if (listed) {
      console.log(`  = ${label} already listed`);
      continue;
    }
    if (b20Check) {
      const isB20 = await publicClient.readContract({ address: B20_FACTORY, abi: b20FactoryAbi, functionName: 'isB20', args: [token] });
      if (!isB20) {
        console.warn(`  ✗ ${label} isB20() = false — skipped`);
        continue;
      }
    }
    if (typeof t.nav_price !== 'number' || !(t.nav_price > 0) || !t.nav_price_updated_at) {
      console.warn(`  ✗ ${label} has no nav_price in the API — skipped`);
      continue;
    }

    if (relayMode) {
      console.log(`  + ${label} relay feed: NAV ${t.nav_price} × ${t.multiplier ?? 1} @ ${t.nav_price_updated_at}`);
      plan.push({ token, symbol: t.symbol, tier: TIERS[t.symbol] ?? 2, rec: t });
      continue;
    }

    const feed = feeds.get(token)!;
    try {
      const [decimals, round] = await Promise.all([
        publicClient.readContract({ address: feed, abi: aggregatorV3Abi, functionName: 'decimals' }),
        publicClient.readContract({ address: feed, abi: aggregatorV3Abi, functionName: 'latestRoundData' }),
      ]);
      if (round[1] <= 0n) throw new Error('non-positive answer');
      const age = Math.round((Date.now() / 1000 - Number(round[3])) / 3600);
      console.log(`  + ${label} feed ${feed} (${decimals} dec, ${Number(round[1]) / 10 ** decimals} USD NAV, ${age}h old)`);
    } catch (err) {
      console.warn(`  ✗ ${label} feed ${feed} unreadable: ${(err as Error).message.split('\n')[0]} — skipped`);
      continue;
    }
    plan.push({ token, symbol: t.symbol, tier: TIERS[t.symbol] ?? 2, feed, rec: t });
  }

  if (plan.length === 0) return console.log('Nothing to list.');
  if (!execute) return console.log(`\nDry run: ${plan.length} asset(s) would be listed. Re-run with --execute.`);

  const key = (process.env.REGISTRY_OWNER_KEY?.trim() || process.env.KEEPER_PRIVATE_KEY?.trim()) as Hex | undefined;
  if (!key) throw new Error('Set REGISTRY_OWNER_KEY to the registry owner key');
  const account = privateKeyToAccount(key);
  const owner = await publicClient.readContract({ ...contracts.indexRegistry, functionName: 'owner' });
  if (owner.toLowerCase() !== account.address.toLowerCase()) {
    throw new Error(`${account.address} is not the registry owner (${owner})`);
  }
  // `||` not `??`: dotenv sets keys left blank in .env to "".
  const keeperKey = process.env.KEEPER_PRIVATE_KEY?.trim();
  const relayer = getAddress(
    process.env.RELAYER_ADDRESS?.trim() ||
      (keeperKey ? privateKeyToAccount(keeperKey as Hex).address : account.address),
  );
  const wallet = createWalletClient({ account, chain, transport: http(config.rpcUrl) });
  const send = async (label: string, hashP: Promise<Hex>) => {
    const hash = await hashP;
    const r = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (r.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
    return r;
  };

  for (const p of plan) {
    let feed = p.feed;
    if (relayMode) {
      const r = await send(
        `deploy ${p.symbol} feed`,
        wallet.deployContract({
          abi: navRelayFeedAbi,
          bytecode: navRelayFeedBytecode,
          args: [
            owner,
            relayer,
            `${p.symbol} / USD NAV (relayed from Coinbase)`,
            config.relayMaxDeviationBps,
            BigInt(Math.round(p.rec.nav_price! * 1e8)),
            parseUnits(String(p.rec.multiplier ?? 1), 18),
            BigInt(Math.floor(Date.parse(p.rec.nav_price_updated_at!) / 1000)),
          ],
        }),
      );
      feed = r.contractAddress!;
      console.log(`  ✓ ${p.symbol} NavRelayFeed ${feed}`);
    }

    const { request } = await publicClient.simulateContract({
      ...contracts.indexRegistry,
      functionName: 'addAsset',
      args: [p.token, p.symbol, feed!, p.tier, MAX_STALENESS],
      account,
    });
    await send(`addAsset ${p.symbol}`, wallet.writeContract(request));

    if (relayMode) {
      const { request: req2 } = await publicClient.simulateContract({
        ...contracts.indexRegistry,
        functionName: 'setMultiplierSource',
        args: [p.token, feed!],
        account,
      });
      const r = await send(`setMultiplierSource ${p.symbol}`, wallet.writeContract(req2));
      console.log(`  ✓ listed ${p.symbol} (tier ${p.tier}) — ${txUrl(r.transactionHash)}`);
    } else {
      console.log(`  ✓ listed ${p.symbol} (tier ${p.tier})`);
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
