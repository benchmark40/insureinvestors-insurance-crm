import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, "../../"),
  transpilePackages: ["@insureinvestorsv2/db", "@insureinvestorsv2/lib"],
  // Local-dev document uploads go through a server action; production uploads
  // go straight to Vercel Blob from the browser (app/api/documents/upload).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

export default nextConfig;
