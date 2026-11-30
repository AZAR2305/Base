import type { NextConfig } from "next";

// Optional peers pulled in by wagmi's Base Account connector (x402 payments) and WalletConnect
// logging. Index Clash never uses them, so they resolve to empty modules instead of failing the build.
const OPTIONAL = [
  "@x402/core/client",
  "@x402/evm",
  "@x402/evm/exact/client",
  "@x402/evm/upto/client",
  "@x402/svm/exact/client",
  "pino-pretty",
  "lokijs",
  "encoding",
  "@react-native-async-storage/async-storage",
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  // Review fixtures build into their own folder so they never overwrite the real build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: { remotePatterns: [{ protocol: "https", hostname: "**" }] },
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, ...Object.fromEntries(OPTIONAL.map((m) => [m, false])) };
    return config;
  },
};

export default nextConfig;
