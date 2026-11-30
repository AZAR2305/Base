import { erc20Abi, type Abi } from "viem";
import indexDuelJson from "@/abi/IndexDuel.json";
import { INDEX_DUEL, USDC } from "./config";

export const indexDuelAbi = indexDuelJson as Abi;
export { erc20Abi };

export const contracts = {
  indexDuel: { address: INDEX_DUEL, abi: indexDuelAbi },
  usdc: { address: USDC, abi: erc20Abi },
} as const;

export type Allocation = { token: `0x${string}`; weightBps: number };
