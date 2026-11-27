/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api",
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:4000/feed",
    NEXT_PUBLIC_CLUSTER: process.env.NEXT_PUBLIC_CLUSTER || "devnet"
  }
};

module.exports = nextConfig;
