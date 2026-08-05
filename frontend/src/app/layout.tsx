import type { Metadata } from "next";
import "./globals.css";
import { ConditionalLayout } from "@/components/layout/conditional-layout";

export const metadata: Metadata = {
  title: { default: "GM Car Rental – Premium Car Hire Malaysia", template: "%s | GM Car Rental" },
  description: "Malaysia's trusted car rental platform. Browse 200+ premium vehicles, instant booking, free cancellation, and 24/7 support.",
  keywords: ["car rental Malaysia", "rent a car KL", "KLIA car rental", "SUV rental Malaysia"],
  openGraph: {
    title: "GM Car Rental – Premium Car Hire Malaysia",
    description: "Book your perfect rental car in Malaysia. Instant confirmation, free cancellation, 20+ locations.",
    type: "website",
    locale: "en_MY",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <ConditionalLayout>{children}</ConditionalLayout>
      </body>
    </html>
  );
}
