"use client";

import { useParams } from "next/navigation";
import { useAccount } from "wagmi";
import PlayerView from "@/components/PlayerView";
import { sameAddr } from "@/lib/format";

export default function PlayerPage() {
  const { address } = useParams<{ address: string }>();
  const { address: me } = useAccount();
  return <PlayerView address={address} own={sameAddr(address, me)} />;
}
