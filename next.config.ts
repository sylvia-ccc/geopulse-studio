import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" } : {}),
  serverExternalPackages: ["node:sqlite"],
  // Ensure <title>, canonical, OpenGraph, and search-console verification meta tags
  // ALWAYS render synchronously inside <head> (never streamed into <body>) for all bots
  // including Google-Site-Verification, DeepSeekBot, Baiduspider, and ChatGPT-User.
  htmlLimitedBots: /.*/,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
