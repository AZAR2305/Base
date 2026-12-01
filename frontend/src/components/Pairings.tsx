"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAccount } from "wagmi";
import type { Duel } from "@/lib/api";
import { duration, hideCreatorWeights, shortAddr, usdc } from "@/lib/format";
import { LineupInline } from "./Lineup";
import { Countdown, PlayerMark, Ret, StatusTag } from "./ui";

/** Time column: clock length for open duels, time left for active, length otherwise. */
function TimeCell({ d }: { d: Duel }) {
  if (d.status === "OPEN") {
    return (
      <span className="text-[13px]">
        {duration(d.durationSec)} <span className="text-ink-3">clock · waiting</span>
      </span>
    );
  }
  if (d.status === "ACTIVE" && d.endTime && !d.settleable) {
    return (
      <span className="text-[13px]">
        <Countdown to={d.endTime} /> <span className="text-ink-3">left</span>
      </span>
    );
  }
  return <span className="text-[13px] text-ink-2">{duration(d.durationSec)}</span>;
}

function SideCell({ d, side, viewer }: { d: Duel; side: "white" | "black"; viewer?: string }) {
  const legs = side === "white" ? d.creatorIndex : d.opponentIndex;
  const player = side === "white" ? d.creator : d.opponent;
  const ret =
    d.status === "SETTLED"
      ? side === "white"
        ? d.creatorReturnBps
        : d.opponentReturnBps
      : d.live
        ? side === "white"
          ? d.live.creatorReturnBps
          : d.live.opponentReturnBps
        : null;
  const won = d.winner && player && d.winner.toLowerCase() === player.toLowerCase();
  return (
    <span className="flex flex-col gap-0.5 min-w-0">
      <span className="flex items-center gap-2 text-[14px]">
        <PlayerMark side={side} size={10} />
        {player ? <span className={`font-mono text-[12px] ${won ? "font-semibold" : ""}`}>{shortAddr(player)}</span> : <span className="text-ink-3 text-[13px]">Seat open</span>}
        {ret != null && <Ret v={ret} className="text-[13px] font-semibold ml-auto md:ml-2" />}
      </span>
      {player && (
        <span className="text-[13px] truncate">
          <LineupInline legs={legs} hideWeights={side === "white" && hideCreatorWeights(d, viewer)} />
        </span>
      )}
    </span>
  );
}

export default function Pairings({ duels, emptyNote }: { duels: Duel[]; emptyNote?: React.ReactNode }) {
  const router = useRouter();
  const { address } = useAccount();
  if (!duels.length) return <>{emptyNote}</>;
  return (
    <div className="border-t border-ink">
      {/* Desktop: pairings sheet */}
      <table className="hidden md:table w-full text-left">
        <thead>
          <tr className="text-[12px] text-ink-3 border-b border-rule">
            <th className="py-3 pr-4 font-normal w-[72px]">Board</th>
            <th className="py-3 pr-4 font-normal">White · creator</th>
            <th className="py-3 pr-4 font-normal">Black · challenger</th>
            <th className="py-3 pr-4 font-normal text-right">Stake each</th>
            <th className="py-3 pr-4 font-normal">Time</th>
            <th className="py-3 font-normal text-right">Result</th>
          </tr>
        </thead>
        <tbody>
          {duels.map((d) => (
            <tr
              key={d.id}
              onClick={() => router.push(`/duels/${d.id}`)}
              className="group border-b border-rule cursor-pointer transition-colors hover:bg-paper"
            >
              <td className="py-4 pr-4 align-top">
                <Link href={`/duels/${d.id}`} className="font-mono text-[13px] text-ink no-underline group-hover:underline">
                  #{d.id}
                </Link>
              </td>
              <td className="py-4 pr-4 align-top max-w-[300px]">
                <SideCell d={d} side="white" viewer={address} />
              </td>
              <td className="py-4 pr-4 align-top max-w-[300px]">
                <SideCell d={d} side="black" viewer={address} />
              </td>
              <td className="py-4 pr-4 align-top text-right text-[14px] font-semibold tabular-nums whitespace-nowrap">
                {usdc(d.stakeUsdc, d.stakeUsdc % 1 ? 2 : 0)}
              </td>
              <td className="py-4 pr-4 align-top">
                <TimeCell d={d} />
              </td>
              <td className="py-4 align-top text-right">
                <StatusTag duel={d} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Phone: one row per board */}
      <ul className="md:hidden">
        {duels.map((d) => (
          <li key={d.id} className="border-b border-rule">
            <Link href={`/duels/${d.id}`} className="block py-4 no-underline text-ink active:bg-paper">
              <span className="flex items-center justify-between gap-3">
                <span className="font-mono text-[13px]">#{d.id}</span>
                <span className="text-[14px] font-semibold tabular-nums">{usdc(d.stakeUsdc, d.stakeUsdc % 1 ? 2 : 0)}</span>
                <span className="ml-auto">
                  <StatusTag duel={d} />
                </span>
              </span>
              <span className="mt-3 flex flex-col gap-2.5">
                <SideCell d={d} side="white" viewer={address} />
                <SideCell d={d} side="black" viewer={address} />
              </span>
              <span className="mt-3 block">
                <TimeCell d={d} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
