import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Profile photos (2 MB) and student resumes (5 MB) are uploaded through server actions.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  images: { remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }] },
};

export default nextConfig;
