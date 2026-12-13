import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Profile photos (up to 2 MB) are uploaded through server actions.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  images: { remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }] },
};

export default nextConfig;
