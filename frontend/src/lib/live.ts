"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type HistoryPoint, type LiveView } from "./api";

/**
 * Polls the live market view once a second while a duel is on the clock, and keeps a tick series:
 * seeded with the per-minute history since the start, then one point per second.
 */
export function useLiveDuel(id: string | number, active: boolean, endTime?: number | null) {
  const [series, setSeries] = useState<HistoryPoint[]>([]);
  const seeded = useRef(false);
  const bellMs = endTime ? endTime * 1000 : Infinity;
  const running = active && Date.now() < bellMs;

  const q = useQuery<LiveView>({
    queryKey: ["live", String(id)],
    queryFn: () => api.live(id, !seeded.current),
    enabled: active,
    // Tick every second until the bell; after it the race is frozen, so one read is enough.
    refetchInterval: running ? 1_000 : false,
    refetchIntervalInBackground: false,
    staleTime: 0,
  });

  useEffect(() => {
    const v = q.data;
    if (!v || v.creatorReturnBps == null || v.opponentReturnBps == null) return;
    setSeries((prev) => {
      let base = prev;
      if (!seeded.current && v.series?.length) {
        seeded.current = true;
        base = v.series;
      }
      // After the bell, end the line at the bell instead of drawing flat time up to now.
      const t = Math.min(Date.now(), bellMs);
      if (base.length && base[base.length - 1].t >= t) return base;
      const point = { t, creatorReturnBps: v.creatorReturnBps!, opponentReturnBps: v.opponentReturnBps! };
      const next = [...base, point];
      return next.length > 3600 ? next.slice(-3600) : next;
    });
  }, [q.data, q.dataUpdatedAt]);

  return { live: q.data, series, running, error: q.error as Error | null };
}

export const marketCopy: Record<LiveView["marketState"], string> = {
  regular: "US market open",
  pre: "Pre-market",
  post: "After hours",
  closed: "US market closed",
};
