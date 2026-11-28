import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The notification feed moved to /activity; redirect old links before any rendering.
  async redirects() {
    return [{ source: "/notifications", destination: "/activity", permanent: true }];
  },
  // Load these from node_modules at runtime instead of bundling them (libSQL ships native binaries for local files).
  serverExternalPackages: ["nodemailer", "@libsql/client", "libsql"],
  experimental: {
    // Reuse recently viewed pages for 30 s (instant back-and-forth between tabs) and full prefetches for 60 s.
    // Your own changes refresh immediately (server actions revalidate); friends' changes show within these windows.
    staleTimes: { dynamic: 30, static: 60 },
    // Proof photos are compressed in the browser, but allow headroom for originals.
    serverActions: { bodySizeLimit: "10mb" },
  },
};

export default nextConfig;
