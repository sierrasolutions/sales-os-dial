import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Server-only env; never expose secrets via NEXT_PUBLIC_
  poweredByHeader: false,
};

export default nextConfig;
