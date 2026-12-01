"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export const useApiConfig = () => useQuery({ queryKey: ["config"], queryFn: api.config, staleTime: 60_000 });
export const useAssets = () => useQuery({ queryKey: ["assets"], queryFn: api.assets, staleTime: 5 * 60_000 });
export const usePrices = () => useQuery({ queryKey: ["prices"], queryFn: api.snapshot, refetchInterval: 10_000 });

export const useDuels = (status?: string, limit = 20) =>
  useQuery({ queryKey: ["duels", status ?? "all", limit], queryFn: () => api.duels(status, null, limit), refetchInterval: 10_000 });

export const useDuel = (id: string | number) =>
  useQuery({ queryKey: ["duel", String(id)], queryFn: () => api.duel(id), refetchInterval: 5_000 });

export const useHistory = (id: string | number, refetchMs: number | false, enabled = true) =>
  useQuery({ queryKey: ["history", String(id)], queryFn: () => api.history(id), enabled, refetchInterval: refetchMs, refetchIntervalInBackground: false });

export const useLeaderboard = () => useQuery({ queryKey: ["leaderboard"], queryFn: () => api.leaderboard(100), refetchInterval: 30_000 });

export const usePlayerStats = (address?: string) =>
  useQuery({ queryKey: ["player-stats", address], queryFn: () => api.playerStats(address!), enabled: !!address });

export const usePlayerDuels = (address?: string) =>
  useQuery({ queryKey: ["player-duels", address], queryFn: () => api.playerDuels(address!), enabled: !!address, refetchInterval: 15_000 });

export const useActivity = () => useQuery({ queryKey: ["activity"], queryFn: () => api.activity(12), refetchInterval: 15_000 });
