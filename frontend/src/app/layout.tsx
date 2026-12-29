import type { Metadata } from "next";
import "@fontsource-variable/manrope/wght.css";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import "./rental.css";
import "./dropdowns.css";
import { ConditionalLayout } from "@/components/layout/conditional-layout";

export const metadata: Metadata = {
  title: { default: "GM Car Rental | Sandakan, Sabah", template: "%s | GM Car Rental" },
  description: "Compare rental cars for your Sabah trip. Choose pickup at Sandakan Airport or in the city, get an estimate and request a car.",
  robots: { index: false, follow: false }, // The catalogue is still illustrative.
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const staffPreview = process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === "sabah-admin-preview";
  return (
    <html lang="en-MY">
      <body className="min-h-screen flex flex-col">
        <ConditionalLayout staffPreview={staffPreview}>{children}</ConditionalLayout>
      </body>
    </html>
  );
}
