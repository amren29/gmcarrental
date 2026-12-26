import type { NextConfig } from "next";

// Retain the old prototype files for future work without exposing mock accounts or payments.
const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["@libsql/client", "libsql"],
  async redirects() {
    return [
      ...["dashboard", "customers", "locations", "payments", "pricing", "reports", "reviews", "settings", "vehicles"]
        .map(page => ({ source: "/admin/" + page, destination: "/admin/bookings", permanent: false })),
      ...["login", "register", "forgot-password", "dashboard", "confirmation", "checkout/:path*"]
        .map(page => ({ source: "/" + page, destination: "/request-status", permanent: false })),
    ];
  },
};

export default nextConfig;
