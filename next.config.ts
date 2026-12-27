import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: { "/api/welcome-audio/[name]": ["./src/lib/welcome-audio/*.txt"] },
};
export default nextConfig;
