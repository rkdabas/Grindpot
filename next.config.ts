import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Load these from node_modules at runtime instead of bundling them (libSQL ships native binaries for local files).
  serverExternalPackages: ["nodemailer", "@libsql/client", "libsql"],
  experimental: {
    // Proof photos are compressed in the browser, but allow headroom for originals.
    serverActions: { bodySizeLimit: "10mb" },
  },
};

export default nextConfig;
