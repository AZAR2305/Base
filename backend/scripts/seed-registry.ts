/**
 * Seed IndexRegistry with real Coinbase B20 tokenized stocks (Base mainnet).
 *
 *   npm run seed:registry                 # dry run: print what would be listed
 *   npm run seed:registry -- --execute    # send addAsset txs (REGISTRY_OWNER_KEY must own the registry)
 *   npm run seed:registry -- --all        # every token with a NAV feed, not just the 10 launch tickers
 *   npm run seed:registry -- --no-b20-check  # skip isB20() (anvil forks can't run Base's B20 precompiles)
 *
 * Sources everything live — nothing hardcoded that could drift:
 *   - token list:   GET /v1/tokenized-stocks?include_zero_supply=false  (all pages)
 *   - NAV feeds:    GET /v1/tokenized-stocks/nav-feeds
 * and verifies each candidate onchain before listing: B20Factory.isB20(token), feed decimals, and a
 * positive latestRoundData answer.
 */
import 'dotenv/config';
import { createWalletClient, getAddress, http, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

import { config } from '../src/config.js';
import { publicClient, contracts } from '../src/chain.js';
import { fetchAllTokens, fetchNavFeeds } from '../src/coinbase.js';
import { aggregatorV3Abi, b20FactoryAbi } from '../src/abi/extra.js';

const LAUNCH_TICKERS = ['AAPLc', 'TSLAc', 'NVDAc', 'METAc', 'GOOGLc', 'AMZNc', 'MSFTc', 'MSTRc', 'SNDKc', 'SPCXc'];
/** 1 = mega cap, 2 = large cap, 3 = high-beta / thematic. Unlisted symbols default to 2. */
const TIERS: Record<string, number> = {
  AAPLc: 1, MSFTc: 1, NVDAc: 1, GOOGLc: 1, AMZNc: 1, METAc: 1,
  TSLAc: 2,
  MSTRc: 3, SNDKc: 3, SPCXc: 3,
};
const B20_FACTORY: Address = '0xB20f000000000000000000000000000000000000';
/** Covers a long weekend: equity NAV feeds go quiet outside US market hours. */
const MAX_STALENESS = Number(process.env.SEED_MAX_STALENESS ?? 4 * 24 * 3600);

const args = new Set(process.argv.slice(2));
const execute = args.has('--execute');
const all = args.has('--all');
const b20Check = !args.has('--no-b20-check');

async function main() {
  console.log(`Network ${config.network} (chain ${config.chainId}) — registry ${config.deployment.indexRegistry}`);
  if (config.chainId !== 8453) console.warn('⚠ Not Base mainnet: real B20 tokens/feeds only exist on chain 8453.');

  const [tokens, feeds] = await Promise.all([fetchAllTokens({ includeZeroSupply: false }), fetchNavFeeds()]);
  console.log(`Coinbase API: ${tokens.length} tokens with supply, ${feeds.size} NAV feeds`);

  const candidates = tokens.filter((t) => feeds.has(getAddress(t.contract_address)) && (all || LAUNCH_TICKERS.includes(t.symbol)));
  if (!all) {
    const missing = LAUNCH_TICKERS.filter((s) => !candidates.some((c) => c.symbol === s));
    if (missing.length) console.warn(`⚠ No token/feed found for: ${missing.join(', ')}`);
  }

  const plan: { token: Address; symbol: string; feed: Address; tier: number }[] = [];
  for (const t of candidates) {
    const token = getAddress(t.contract_address);
    const feed = feeds.get(token)!;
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
    try {
      const [decimals, round] = await Promise.all([
        publicClient.readContract({ address: feed, abi: aggregatorV3Abi, functionName: 'decimals' }),
        publicClient.readContract({ address: feed, abi: aggregatorV3Abi, functionName: 'latestRoundData' }),
      ]);
      const age = Math.round((Date.now() / 1000 - Number(round[3])) / 3600);
      if (round[1] <= 0n) throw new Error('non-positive answer');
      console.log(`  + ${label} feed ${feed} (${decimals} dec, ${Number(round[1]) / 10 ** decimals} USD NAV, ${age}h old)`);
    } catch (err) {
      console.warn(`  ✗ ${label} feed ${feed} unreadable: ${(err as Error).message.split('\n')[0]} — skipped`);
      continue;
    }
    plan.push({ token, symbol: t.symbol, feed, tier: TIERS[t.symbol] ?? 2 });
  }

  if (plan.length === 0) return console.log('Nothing to list.');
  if (!execute) return console.log(`\nDry run: ${plan.length} asset(s) would be listed. Re-run with --execute.`);

  const key = (process.env.REGISTRY_OWNER_KEY ?? process.env.KEEPER_PRIVATE_KEY) as Hex | undefined;
  if (!key) throw new Error('Set REGISTRY_OWNER_KEY to the registry owner key');
  const account = privateKeyToAccount(key);
  const owner = await publicClient.readContract({ ...contracts.indexRegistry, functionName: 'owner' });
  if (owner.toLowerCase() !== account.address.toLowerCase()) {
    throw new Error(`${account.address} is not the registry owner (${owner})`);
  }
  const wallet = createWalletClient({ account, chain: publicClient.chain, transport: http(config.rpcUrl) });

  for (const p of plan) {
    const { request } = await publicClient.simulateContract({
      ...contracts.indexRegistry,
      functionName: 'addAsset',
      args: [p.token, p.symbol, p.feed, p.tier, MAX_STALENESS],
      account,
    });
    const hash = await wallet.writeContract(request);
    await publicClient.waitForTransactionReceipt({ hash });
    console.log(`  ✓ listed ${p.symbol} (tier ${p.tier}) — ${hash}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
