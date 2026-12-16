import type { NextConfig } from "next";

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const backendOrigin = rawApiUrl.replace(/\/api\/?$/, "").replace(/\/$/, "");

const nextConfig: NextConfig = {
  skipTrailingSlashRedirect: true,
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  async redirects() {
    return [
      {
        source: "/chat",
        destination: "/dashboard",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
      {
        source: "/payroll",
        destination: "/payroll/index.html",
      },
      {
        source: "/payroll/",
        destination: "/payroll/index.html",
      },
      {
        source: "/ivr-energy-logo.png",
        destination: "/payroll/ivr-energy-logo.png",
      },
      {
        source: "/material-spec",
        destination: "/material-spec/index.html",
      },
      {
        source: "/material-spec/",
        destination: "/material-spec/index.html",
      },
    ];
  },
};

export default nextConfig;
