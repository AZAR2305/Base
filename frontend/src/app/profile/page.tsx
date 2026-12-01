"use client";

import { useAccount } from "wagmi";
import { WalletButton } from "@/components/Nav";
import PlayerView from "@/components/PlayerView";
import { PageHead, Wrap } from "@/components/ui";

export default function ProfilePage() {
  const { address, isConnected } = useAccount();
  if (!isConnected || !address)
    return (
      <>
        <PageHead title="Profile" lede="Connect a wallet to see your record, returns, net result and every duel you played." />
        <Wrap className="pt-10 max-w-[360px]">
          <WalletButton full />
        </Wrap>
      </>
    );
  return <PlayerView address={address} own />;
}
