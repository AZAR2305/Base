"use client";

import { useState } from "react";

/** The stock's initials, replaced by the Coinbase metadata logo once it has loaded. */
export function AssetLogo({ symbol, src, size = 24 }: { symbol: string; src?: string; size?: number }) {
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  const showImg = src && state !== "failed";
  return (
    <span className="relative shrink-0 inline-block" style={{ width: size, height: size }}>
      <span
        aria-hidden
        className={`absolute inset-0 inline-flex items-center justify-center rounded-full border border-ink bg-paper font-semibold transition-opacity ${
          state === "ok" ? "opacity-0" : "opacity-100"
        }`}
        style={{ fontSize: Math.max(8, size * 0.36) }}
      >
        {symbol.replace(/c$/, "").slice(0, 2)}
      </span>
      {showImg && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          onLoad={() => setState("ok")}
          onError={() => setState("failed")}
          className={`absolute inset-0 rounded-full transition-opacity ${state === "ok" ? "opacity-100" : "opacity-0"}`}
          style={{ width: size, height: size }}
        />
      )}
    </span>
  );
}
