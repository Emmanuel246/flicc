import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Monorepo root (pnpm workspace), so file tracing does not pick a parent lockfile.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // @flicc/shared is plain CommonJS published from source in the monorepo.
  transpilePackages: ["@flicc/shared"],
  poweredByHeader: false,
};

export default nextConfig;
