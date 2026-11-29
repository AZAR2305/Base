import {
  createPublicClient,
  createWalletClient,
  http,
  type Chain,
  type PublicClient,
  type WalletClient,
  type Account,
  type Transport,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base, baseSepolia, foundry } from 'viem/chains';

import { config } from './config.js';
import { indexDuelAbi, indexRegistryAbi, duelRegistryAbi } from './abi/index.js';

export const chain: Chain = { base, 'base-sepolia': baseSepolia, local: foundry }[config.network];

export const publicClient: PublicClient = createPublicClient({
  chain,
  // JSON-RPC batching keeps per-request overhead low against rate-limited public endpoints.
  transport: http(config.rpcUrl, { batch: { wait: 16 }, retryCount: 3, timeout: 20_000 }),
});

export const keeperAccount: Account | undefined = config.keeperKey
  ? privateKeyToAccount(config.keeperKey)
  : undefined;

export const walletClient: WalletClient<Transport, Chain, Account> | undefined = keeperAccount
  ? createWalletClient({ account: keeperAccount, chain, transport: http(config.rpcUrl, { retryCount: 2 }) })
  : undefined;

export const contracts = {
  indexDuel: { address: config.deployment.indexDuel, abi: indexDuelAbi },
  indexRegistry: { address: config.deployment.indexRegistry, abi: indexRegistryAbi },
  duelRegistry: { address: config.deployment.duelRegistry, abi: duelRegistryAbi },
} as const;

export function txUrl(hash: string): string {
  return config.explorer ? `${config.explorer}/tx/${hash}` : hash;
}
