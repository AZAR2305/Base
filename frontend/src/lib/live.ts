"use client";

import { useQuery } from "@tanstack/react-query";
import { api, type LiveView } from "./api";

/**
 * Polls the live market view once a second while a duel is on the clock (the clock faces and legs).
 * The chart itself comes from the server's race tape, so every viewer sees the same line.
 */
export function useLiveDuel(id: string | number, active: boolean, endTime?: number | null) {
  const bellMs = endTime ? endTime * 1000 : Infinity;
  const running = active && Date.now() < bellMs;

  const q = useQuery<LiveView>({
    queryKey: ["live", String(id)],
    queryFn: () => api.live(id),
    enabled: active,
    // Tick every second until the bell; after it the race is frozen, so one read is enough.
    refetchInterval: running ? 1_000 : false,
    refetchIntervalInBackground: false,
    staleTime: 0,
  });

  return { live: q.data, running, error: q.error as Error | null };
}

export const marketCopy: Record<LiveView["marketState"], string> = {
  regular: "US market open",
  pre: "Pre-market",
  post: "After hours",
  closed: "US market closed",
};
