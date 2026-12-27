import type { NextConfig } from "next";
import { INDEXER_URL, KEEPER_URL, MCP_URL, RELAYER_URL } from "./lib/stellar/config";

/** The outside servers the app talks to. A network or chain added to the SDK has to be added here too. */
const OUTSIDE_ORIGINS = [
  /** Stellar testnet. */
  "https://soroban-testnet.stellar.org",
  "https://horizon-testnet.stellar.org",
  "https://friendbot.stellar.org",
  /** The chains that USDC can come from, and Circle, which confirms each transfer. */
  "https://sepolia.base.org",
  "https://ethereum-sepolia-rpc.publicnode.com",
  "https://sepolia-rollup.arbitrum.io",
  "https://rpc.testnet.arc.io",
  "https://iris-api-sandbox.circle.com",
  /** The public parameters that bb.js builds proofs with. */
  "https://crs.aztec.network",
];

const serviceOrigins = new Set(
  [INDEXER_URL, KEEPER_URL, MCP_URL, RELAYER_URL]
    .filter((url) => url !== undefined)
    .map((url) => new URL(url).origin),
);

/** What a page may load. Inline scripts stay allowed because a nonce would force every page to render per request.
`connect-src` takes `data:` because bb.js fetches the WebAssembly it carries inside its own file. */
const contentSecurityPolicy = [
  "default-src 'self'",
  /** The proofs run as WebAssembly; React's development build also uses eval. */
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  `connect-src ${["'self'", "data:", ...OUTSIDE_ORIGINS, ...serviceOrigins].join(" ")}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  /** No other site may frame the app and overlay its payment buttons. */
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  typedRoutes: true,
  /** Without these two, `next dev` writes files with instructions for AI agents into the project. */
  agentRules: false,
  experimental: { agentUpgrade: false },
  /** Every picture is small already. Otherwise anyone could keep the server busy by asking for new sizes. */
  images: { unoptimized: true },
  /** bb.js proves with SharedArrayBuffer, which browsers enable only on cross-origin isolated pages. */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          /** Browsers ignore it over plain http, as on your own computer. */
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
