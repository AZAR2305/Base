import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rainbowWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { base, baseSepolia } from "wagmi/chains";
import { CHAIN_ID, RPC_URL, WALLETCONNECT_PROJECT_ID } from "./config";

export const chain = CHAIN_ID === base.id ? base : baseSepolia;

// WalletConnect-based wallets need a project id; without one, offer the ones that work without it.
const wallets = WALLETCONNECT_PROJECT_ID
  ? [coinbaseWallet, metaMaskWallet, rainbowWallet, walletConnectWallet]
  : [coinbaseWallet, injectedWallet];

const connectors = connectorsForWallets([{ groupName: "Wallets", wallets }], {
  appName: "Index Clash",
  projectId: WALLETCONNECT_PROJECT_ID || "index-clash-local",
});

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors,
  transports: { [chain.id]: http(RPC_URL) } as Record<number, ReturnType<typeof http>>,
  ssr: true,
});
