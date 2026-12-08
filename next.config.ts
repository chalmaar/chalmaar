import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  // This tells Vercel how to handle the image library (sharp)
  serverExternalPackages: ['sharp'], 
  experimental: {
    serverComponentsExternalPackages: ['sharp'],
  },
};

export default nextConfig;
