const path = require("node:path");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Monorepo root (pnpm workspace), so file tracing does not pick a parent lockfile.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // @flicc/shared is plain CommonJS published from source in the monorepo.
  transpilePackages: ["@flicc/shared"],
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api",
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:4000/feed",
    NEXT_PUBLIC_CLUSTER: process.env.NEXT_PUBLIC_CLUSTER || "devnet",
  },
};

module.exports = nextConfig;
