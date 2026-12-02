import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, "../../"),
  transpilePackages: ["@insureinvestorsv2/db", "@insureinvestorsv2/lib"],
  // Server-action uploads (submission documents). Vercel caps function request
  // bodies at ~4.5 MB, so stay under it; larger files need a direct-to-Blob upload.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

export default nextConfig;
