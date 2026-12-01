/**
 * Auto-settlement keeper.
 *
 * On Sui this was a privileged AdminCap holder computing returns off-chain. On Base, settleDuel() is
 * permissionless and computes the outcome onchain, so this is just a convenience bot that calls public
 * functions on a timer — any wallet (including the players) could do the same. Each tick it:
 *   1. settles ACTIVE duels past endTime             (settleDuel)
 *   2. refunds ACTIVE duels past the grace period    (refundDuel — oracle outage safety valve)
 *   3. cancels OPEN duels past their join deadline   (cancelDuel — creator refunded, per the SRS edge case)
 *
 * Settling (1) is off unless KEEPER_AUTO_SETTLE=true: by default a player settles their own duel.
 *
 * Every call is simulated first, so a revert (e.g. StalePrice over a weekend) costs no gas.
 */
import { BaseError, ContractFunctionRevertedError, formatEther, type Hash } from 'viem';

import { publicClient, walletClient, keeperAccount, contracts, txUrl } from './chain.js';
import { config } from './config.js';
import { allDuelsInStatus } from './duels.js';

type Action = 'settleDuel' | 'refundDuel' | 'cancelDuel';

export interface KeeperAction {
  action: Action;
  duelId: number;
  ok: boolean;
  txHash?: Hash;
  error?: string;
  at: number;
}

const recent: KeeperAction[] = [];
const quietUntil = new Map<string, number>(); // throttle repeated "waiting" logs per duel
let running = false;
let lastTickAt = 0;
let lastTickError: string | null = null;
let ticks = 0;

/** Decoded custom-error name from a viem contract error, if any. */
export function revertName(err: unknown): string | undefined {
  if (err instanceof BaseError) {
    const r = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) return r.data?.errorName ?? r.reason ?? undefined;
  }
  return undefined;
}

function record(a: Omit<KeeperAction, 'at'>): KeeperAction {
  const full = { ...a, at: Date.now() };
  recent.unshift(full);
  if (recent.length > 50) recent.pop();
  return full;
}

/** Simulate, send, and wait for one IndexDuel call. */
export async function execute(action: Action, duelId: number): Promise<KeeperAction> {
  if (!walletClient || !keeperAccount) {
    return record({ action, duelId, ok: false, error: 'KEEPER_PRIVATE_KEY not configured' });
  }
  try {
    const { request } = await publicClient.simulateContract({
      ...contracts.indexDuel,
      functionName: action,
      args: [BigInt(duelId)],
      account: keeperAccount,
    });
    const hash = await walletClient.writeContract(request);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
    if (receipt.status !== 'success') throw new Error(`tx ${hash} reverted`);
    console.log(`[keeper] ${action}(${duelId}) ✓ ${txUrl(hash)}`);
    return record({ action, duelId, ok: true, txHash: hash });
  } catch (err) {
    const name = revertName(err);
    return record({ action, duelId, ok: false, error: name ?? (err as Error).message.split('\n')[0] });
  }
}

function logThrottled(key: string, msg: string): void {
  const now = Date.now();
  if ((quietUntil.get(key) ?? 0) > now) return;
  quietUntil.set(key, now + 10 * 60_000);
  console.log(msg);
}

async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const [block, grace] = await Promise.all([
      publicClient.getBlock(),
      publicClient.readContract({ ...contracts.indexDuel, functionName: 'settlementGracePeriod' }),
    ]);
    const now = block.timestamp; // contract time, not wall-clock

    for (const v of await allDuelsInStatus('ACTIVE')) {
      const id = Number(v.id);
      const { endTime } = v.duel;
      if (now < endTime) continue;

      const action: Action = now > endTime + grace ? 'refundDuel' : 'settleDuel';
      if (action === 'settleDuel' && !config.keeperAutoSettle) continue; // a player settles it
      const res = await execute(action, id);
      if (!res.ok) {
        if (res.error === 'StalePrice' || res.error === 'SequencerDown' || res.error === 'SequencerGracePeriodNotOver') {
          logThrottled(`stale-${id}`, `[keeper] duel ${id}: waiting for fresh prices (${res.error}) — will retry`);
        } else if (res.error !== 'WrongStatus') {
          // WrongStatus = someone else (maybe a player) settled first — that's fine.
          logThrottled(`err-${id}`, `[keeper] ${action}(${id}) failed: ${res.error}`);
        }
      }
    }

    if (config.keeperCancelExpired) {
      for (const v of await allDuelsInStatus('OPEN')) {
        if (now <= v.duel.joinDeadline) continue;
        const res = await execute('cancelDuel', Number(v.id));
        if (!res.ok && res.error !== 'WrongStatus') {
          logThrottled(`cancel-${v.id}`, `[keeper] cancelDuel(${v.id}) failed: ${res.error}`);
        }
      }
    }
    lastTickError = null;
  } catch (err) {
    lastTickError = (err as Error).message.split('\n')[0];
    console.warn('[keeper] tick failed:', lastTickError);
  } finally {
    lastTickAt = Date.now();
    ticks++;
    running = false;
  }
}

export async function startKeeper(): Promise<void> {
  if (!config.keeperEnabled || !keeperAccount) {
    console.log('[keeper] OFF (set KEEPER_PRIVATE_KEY to enable auto-settlement)');
    return;
  }
  const bal = await publicClient.getBalance({ address: keeperAccount.address }).catch(() => 0n);
  console.log(
    `[keeper] ON — ${keeperAccount.address} (${formatEther(bal)} ETH), every ${config.keeperPollMs / 1000}s, ` +
      (config.keeperAutoSettle ? 'settles at the bell' : 'players settle; keeper only refunds and cancels'),
  );
  if (bal === 0n) console.warn('[keeper] keeper wallet has no ETH for gas');
  setTimeout(() => void tick(), 3_000);
  setInterval(() => void tick(), config.keeperPollMs);
}

export async function keeperStatus() {
  const address = keeperAccount?.address ?? null;
  const balance = address ? await publicClient.getBalance({ address }).catch(() => null) : null;
  return {
    enabled: config.keeperEnabled && Boolean(keeperAccount),
    autoSettle: config.keeperAutoSettle,
    address,
    balanceEth: balance === null ? null : formatEther(balance),
    pollMs: config.keeperPollMs,
    ticks,
    lastTickAt,
    lastTickError,
    recent: recent.slice(0, 20),
  };
}
