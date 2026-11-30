/**
 * Owner-only: change IndexDuel's duel limits (no redeploy needed).
 *
 *   npm run set-limits                          # dry run: shows current → new, sends nothing
 *   npm run set-limits -- --execute             # sends setLimits from the owner key
 *   npm run set-limits -- --min-duration 60 --max-duration 86400 --execute
 *
 * Only the fields you pass change; every other limit is re-sent with its current onchain value.
 * The key is read from REGISTRY_OWNER_KEY, else KEEPER_PRIVATE_KEY, in backend/.env. It must be the
 * contract owner (the deployer), and it never leaves this machine.
 */
import 'dotenv/config';
import { createWalletClient, http, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { chain, contracts, publicClient, txUrl } from '../src/chain.js';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const execute = args.includes('--execute');

const read = <T>(functionName: string) =>
  publicClient.readContract({ ...contracts.indexDuel, functionName } as never) as Promise<T>;

const [owner, minStake, minDuration, maxDuration, maxJoinWindow, grace] = await Promise.all([
  read<string>('owner'),
  read<bigint>('minStake'),
  read<bigint>('minDuration'),
  read<bigint>('maxDuration'),
  read<bigint>('maxJoinWindow'),
  read<bigint>('settlementGracePeriod'),
]);

const next = {
  minStake: flag('min-stake') ? BigInt(flag('min-stake')!) : minStake,
  // Default change: 60 s minimum clock, so 1 / 2 / 5 minute duels are all allowed.
  minDuration: BigInt(flag('min-duration') ?? '60'),
  maxDuration: flag('max-duration') ? BigInt(flag('max-duration')!) : maxDuration,
  maxJoinWindow: flag('max-join-window') ? BigInt(flag('max-join-window')!) : maxJoinWindow,
  grace: flag('grace') ? BigInt(flag('grace')!) : grace,
};

console.log(`IndexDuel ${contracts.indexDuel.address} on ${chain.name}, owner ${owner}`);
console.table({
  'minStake (USDC raw)': { current: minStake.toString(), next: next.minStake.toString() },
  'minDuration (s)': { current: minDuration.toString(), next: next.minDuration.toString() },
  'maxDuration (s)': { current: maxDuration.toString(), next: next.maxDuration.toString() },
  'maxJoinWindow (s)': { current: maxJoinWindow.toString(), next: next.maxJoinWindow.toString() },
  'settlementGracePeriod (s)': { current: grace.toString(), next: next.grace.toString() },
});

const key = (process.env.REGISTRY_OWNER_KEY?.trim() || process.env.KEEPER_PRIVATE_KEY?.trim() || '') as Hex;
if (!key) {
  console.error('No owner key: set REGISTRY_OWNER_KEY (or KEEPER_PRIVATE_KEY) in backend/.env to the deployer key.');
  process.exit(1);
}
const account = privateKeyToAccount(key);
if (account.address.toLowerCase() !== owner.toLowerCase()) {
  console.error(`The key in .env is ${account.address}, but the contract owner is ${owner}. Use the owner's key.`);
  process.exit(1);
}

const { request } = await publicClient.simulateContract({
  ...contracts.indexDuel,
  functionName: 'setLimits',
  args: [next.minStake, next.minDuration, next.maxDuration, next.maxJoinWindow, next.grace],
  account,
} as never);

if (!execute) {
  console.log('Dry run OK (the call simulates cleanly). Re-run with --execute to send it.');
  process.exit(0);
}

const wallet = createWalletClient({ account, chain, transport: http(process.env.RPC_URL || undefined) });
const hash = await wallet.writeContract(request as never);
console.log(`Sent: ${txUrl(hash)}`);
const receipt = await publicClient.waitForTransactionReceipt({ hash });
console.log(receipt.status === 'success' ? `Confirmed in block ${receipt.blockNumber}.` : 'Reverted.');
console.log(`minDuration is now ${await read<bigint>('minDuration')} s. Restart the backend so /api/config picks it up.`);
