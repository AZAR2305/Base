import type { Address } from "viem";

const env = (v: string | undefined, fallback: string) => (v && v.trim() !== "" ? v.trim() : fallback);

export const CHAIN_ID = Number(env(process.env.NEXT_PUBLIC_CHAIN_ID, "84532"));
export const RPC_URL = env(process.env.NEXT_PUBLIC_RPC_URL, "https://sepolia.base.org");
export const EXPLORER_URL = env(process.env.NEXT_PUBLIC_EXPLORER_URL, "https://sepolia.basescan.org");
export const API_URL = env(process.env.NEXT_PUBLIC_API_URL, "http://localhost:3001").replace(/\/$/, "");

export const INDEX_DUEL = env(
  process.env.NEXT_PUBLIC_INDEX_DUEL_ADDRESS,
  "0x7b3fdB57F29492CDce2905d0e4aC74876B1F173D",
) as Address;
export const USDC = env(process.env.NEXT_PUBLIC_USDC_ADDRESS, "0x036CbD53842c5426634e7929541eC2318f3dCF7e") as Address;
export const USDC_DECIMALS = Number(env(process.env.NEXT_PUBLIC_USDC_DECIMALS, "6"));

export const WALLETCONNECT_PROJECT_ID = env(process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID, "");

export const IS_TESTNET = CHAIN_ID === 84532;
export const NETWORK_NAME = IS_TESTNET ? "Base Sepolia" : "Base";

export const explorerTx = (hash: string) => `${EXPLORER_URL}/tx/${hash}`;
export const explorerAddress = (addr: string) => `${EXPLORER_URL}/address/${addr}`;
