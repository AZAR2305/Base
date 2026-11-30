"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { RainbowKitProvider, lightTheme } from "@rainbow-me/rainbowkit";
import { wagmiConfig, chain } from "@/lib/wagmi";

const theme = lightTheme({
  accentColor: "#16181a",
  accentColorForeground: "#f3f5f1",
  borderRadius: "none",
  fontStack: "system",
  overlayBlur: "small",
});
theme.colors.modalBackground = "#f3f5f1";
theme.colors.modalBorder = "#c3cbc0";
theme.fonts.body = "var(--font-archivo), system-ui, sans-serif";

export default function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={client}>
        <RainbowKitProvider theme={theme} initialChain={chain} modalSize="compact">
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
