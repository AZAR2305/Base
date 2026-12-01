import Link from "next/link";
import { EXPLORER_URL, INDEX_DUEL, NETWORK_NAME, USDC, IS_TESTNET } from "@/lib/config";

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-ink bg-paper">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8 py-12 grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-[420px]">
          <p className="wide text-[22px] font-bold">Index Clash</p>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-2">
            Head-to-head duels over Coinbase tokenized stocks on {NETWORK_NAME}. Prices are Chainlink NAV × the live B20
            multiplier. Settlement is a public function anyone can call.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-col gap-2 text-[14px]">
          <span className="text-[12px] text-ink-3 mb-1">Play</span>
          <Link href="/create" className="text-ink">Create a duel</Link>
          <Link href="/duels" className="text-ink">Arena</Link>
          <Link href="/leaderboard" className="text-ink">Leaderboard</Link>
          <Link href="/profile" className="text-ink">Profile</Link>
          <Link href="/pitch" className="text-ink">Pitch deck</Link>
        </nav>
        <div className="flex flex-col gap-2 text-[14px]">
          <span className="text-[12px] text-ink-3 mb-1">Onchain</span>
          <a href={`${EXPLORER_URL}/address/${INDEX_DUEL}`} target="_blank" rel="noreferrer" className="text-ink">
            IndexDuel contract
          </a>
          <a href={`${EXPLORER_URL}/address/${USDC}`} target="_blank" rel="noreferrer" className="text-ink">
            USDC stake token
          </a>
          {IS_TESTNET && (
            <a href="https://faucet.circle.com" target="_blank" rel="noreferrer" className="text-ink">
              Test USDC faucet
            </a>
          )}
        </div>
      </div>
      <div className="border-t border-rule">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8 py-4 text-[12px] text-ink-3">
          Built for the Base Stocks Maxxing Season. Not investment advice; tokenized equities carry market risk.
        </div>
      </div>
    </footer>
  );
}
