import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: [
    'localhost',
    'localhost:3000',
    '127.0.0.1',
    '127.0.0.1:3000',
    '172.17.21.103',
    '172.17.21.103:3000',
    '192.168.118.85',
    '192.168.118.85:3000',
    '192.168.32.85',
    '172.11.246.49',
    '192.168.11.2',
    '26.208.72.204',
    '26.208.72.204:3000'
  ],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
