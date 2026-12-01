import type { Duel } from "./api";

export const shortAddr = (a?: string | null) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");

/** Signed basis points → "+2.50%". Always carries a sign so gain/loss never relies on colour. */
export function bps(v: number | null | undefined, digits = 2): string {
  if (v == null || Number.isNaN(v)) return "—";
  const pct = v / 100;
  const sign = v > 0 ? "+" : v < 0 ? "−" : "±";
  return `${sign}${Math.abs(pct).toFixed(digits)}%`;
}

export const weight = (w: number) => `${(w / 100).toFixed(w % 100 === 0 ? 0 : 1)}%`;

export const usdc = (n: number | null | undefined, digits = 2) =>
  n == null ? "—" : `${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })} USDC`;

export const usd = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

export function duration(sec: number): string {
  if (sec < 60) return `${sec} s`;
  if (sec < 3600) {
    const m = sec / 60;
    return `${Number.isInteger(m) ? m : m.toFixed(1)} min`;
  }
  if (sec < 86400) {
    const h = sec / 3600;
    return `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
  }
  const d = sec / 86400;
  return `${Number.isInteger(d) ? d : d.toFixed(1)} d`;
}

/** Clock display: H:MM:SS or M:SS, d + h past a day. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d}d ${pad(h)}:${pad(m)}`;
  if (h > 0) return `${h}:${pad(m)}:${pad(sec)}`;
  return `${m}:${pad(sec)}`;
}

export function ago(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Tournament notation from White's (creator's) side: 1-0, 0-1, ½-½. */
export function resultNotation(d: Duel): string | null {
  if (d.status !== "SETTLED") return null;
  if (d.isDraw) return "½–½";
  if (d.winner && d.winner.toLowerCase() === d.creator.toLowerCase()) return "1–0";
  return "0–1";
}

/** White's weights stay private while a duel is open: only its creator sees them until a challenger joins. */
export const hideCreatorWeights = (d: { status: string; creator: string }, viewer?: string | null) =>
  d.status === "OPEN" && !(viewer && viewer.toLowerCase() === d.creator.toLowerCase());

export const sameAddr = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Index legs sorted heaviest first — every basket reads as an ordered line-up. */
export const lineup = <T extends { weightBps: number }>(legs: T[]) => [...legs].sort((a, b) => b.weightBps - a.weightBps);

export function decodeError(e: unknown): string {
  const err = e as { shortMessage?: string; message?: string; cause?: { data?: { errorName?: string } } };
  const name = err?.cause?.data?.errorName;
  const map: Record<string, string> = {
    StakeTooLow: "Stake is below the minimum.",
    InvalidDuration: "Duration is outside the allowed range.",
    InvalidJoinWindow: "Join window is outside the allowed range.",
    JoinWindowClosed: "The join window for this duel has closed.",
    CannotJoinOwnDuel: "You created this duel, so you can't join it.",
    StalePrice: "Price feeds are stale (markets closed). Try again during US market hours.",
    WrongStatus: "This duel is no longer in the right state for that action.",
    NotCancellable: "This duel can't be cancelled right now.",
    NotExpired: "The duel hasn't reached its end time yet.",
    EnforcedPause: "New duels are paused.",
    WeightsMustSumTo100: "Weights must add up to exactly 100%.",
    DuplicateAsset: "Each stock can appear only once in a basket.",
    AssetInactive: "One of the stocks is not active.",
  };
  if (name && map[name]) return map[name];
  const msg = err?.shortMessage ?? err?.message ?? "Transaction failed.";
  for (const k of Object.keys(map)) if (msg.includes(k)) return map[k];
  if (/User rejected|denied/i.test(msg)) return "You rejected the request in your wallet.";
  const code = (e as { code?: number; cause?: { code?: number } })?.code ?? (e as { cause?: { code?: number } })?.cause?.code;
  if (code === 4100 || /not been authorized/i.test(msg))
    return "Your wallet hasn't authorized this site for this account. Unlock your wallet, approve Index Clash's connection request, and try again. If it keeps happening, disconnect from the account menu and reconnect.";
  if (/insufficient funds/i.test(msg)) return "Not enough Base Sepolia ETH for gas. Get some from a Base Sepolia faucet.";
  return msg.split("\n")[0];
}
