import type { NextConfig } from "next";

// Keep unused prototype pages inaccessible.
const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["@libsql/client", "libsql", "pdf-lib", "@pdf-lib/fontkit"],
  outputFileTracingIncludes: {
    "/api/requests/document": ["./src/lib/server/pdf/fonts/*.ttf"],
    "/admin/reports/export": ["./src/lib/server/pdf/fonts/*.ttf"],
    "/admin/payments/pdf": ["./src/lib/server/pdf/fonts/*.ttf"],
    "/admin/bookings/whatsapp/prepare": ["./src/lib/server/pdf/fonts/*.ttf"],
    "/admin/bookings/whatsapp/qr": ["./src/lib/server/pdf/fonts/*.ttf"],
    "/admin/bookings/whatsapp/send": ["./src/lib/server/pdf/fonts/*.ttf"],
  },
  async redirects() {
    return [
      { source: "/contact-us", destination: "/contact", permanent: false },
      ...["customers", "pricing", "reviews", "settings"]
        .map(page => ({ source: "/admin/" + page, destination: "/admin/bookings", permanent: false })),
      ...["login", "register", "forgot-password", "dashboard", "confirmation", "checkout/:path*"]
        .map(page => ({ source: "/" + page, destination: "/request-status", permanent: false })),
    ];
  },
};

export default nextConfig;
