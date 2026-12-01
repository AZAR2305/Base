"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Menu, X } from "lucide-react";
import { NETWORK_NAME } from "@/lib/config";

const LINKS = [
  { href: "/duels", label: "Arena" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/profile", label: "Profile" },
];

export function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2.5 no-underline text-ink" aria-label="Index Clash home">
      <span aria-hidden className="flex">
        <span className="w-3.5 h-3.5 border border-ink bg-paper" />
        <span className="w-3.5 h-3.5 border border-ink border-l-0 bg-ink" />
      </span>
      <span className="wide text-[17px] font-bold tracking-[-0.02em]">Index Clash</span>
    </Link>
  );
}

export function WalletButton({ full = false }: { full?: boolean }) {
  return (
    <ConnectButton.Custom>
      {({ account, chain, openAccountModal, openChainModal, openConnectModal, mounted }) => {
        const ready = mounted;
        const cls = `h-10 px-4 text-[14px] font-semibold transition-colors ${full ? "w-full h-12" : ""}`;
        if (!ready) return <span className={`${cls} inline-block w-[132px] bg-paper-2`} aria-hidden />;
        if (!account)
          return (
            <button onClick={openConnectModal} className={`${cls} bg-ink text-paper hover:bg-[#2c2f32]`}>
              Connect wallet
            </button>
          );
        if (chain?.unsupported)
          return (
            <button onClick={openChainModal} className={`${cls} bg-loss text-paper`}>
              Switch to {NETWORK_NAME}
            </button>
          );
        return (
          <button
            onClick={openAccountModal}
            className={`${cls} border border-ink text-ink hover:bg-ink hover:text-paper inline-flex items-center justify-center gap-2`}
          >
            <span aria-hidden className="w-2 h-2 bg-gain" />
            <span className="font-mono text-[13px]">{account.displayName}</span>
          </button>
        );
      }}
    </ConnectButton.Custom>
  );
}

export default function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);

  const active = (href: string) => path === href || path.startsWith(href + "/");

  return (
    <header className="sticky top-0 z-50 bg-ground/92 backdrop-blur-[6px] border-b border-rule">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
        <Wordmark />

        <nav aria-label="Main" className="hidden md:flex items-center gap-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active(l.href) ? "page" : undefined}
              className={`h-10 px-3 inline-flex items-center text-[14px] font-medium no-underline transition-colors ${
                active(l.href) ? "text-ink underline decoration-2 underline-offset-[22px]" : "text-ink-2 hover:text-ink"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          <span className="text-[12px] text-ink-3">{NETWORK_NAME}</span>
          <Link
            href="/create"
            className="h-10 px-4 inline-flex items-center text-[14px] font-semibold border border-ink no-underline text-ink hover:bg-ink hover:text-paper transition-colors"
          >
            Create a duel
          </Link>
          <WalletButton />
        </div>

        <button
          className="md:hidden h-11 w-11 -mr-2 inline-flex items-center justify-center"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? "Close menu" : "Open menu"}
        >
          {open ? <X size={22} strokeWidth={1.75} /> : <Menu size={22} strokeWidth={1.75} />}
        </button>
      </div>

      {open && (
        <div id="mobile-menu" className="md:hidden fixed inset-x-0 top-16 bottom-0 bg-ground z-50 border-t border-rule">
          <nav aria-label="Mobile" className="px-5 py-4 flex flex-col">
            {[{ href: "/create", label: "Create a duel" }, ...LINKS].map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="h-14 flex items-center justify-between border-b border-rule text-[20px] font-semibold no-underline text-ink"
              >
                {l.label}
                {active(l.href) && <span aria-hidden className="w-2 h-2 bg-ink" />}
              </Link>
            ))}
            <div className="pt-6 flex flex-col gap-3">
              <WalletButton full />
              <span className="text-[12px] text-ink-3 text-center">{NETWORK_NAME}</span>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
