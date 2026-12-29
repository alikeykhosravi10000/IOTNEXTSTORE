import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // proxy.ts now covers the upload routes and buffers their body. The API
    // accepts 10 MB files, plus the multipart overhead.
    proxyClientMaxBodySize: "11mb",
  },
};

export default nextConfig;
