import type { Metadata } from "next";
import "@fontsource-variable/manrope/wght.css";
import "./globals.css";
import "./rental.css";
import { ConditionalLayout } from "@/components/layout/conditional-layout";

export const metadata: Metadata = {
  title: { default: "GM Car Rental | Kota Kinabalu, Sabah", template: "%s | GM Car Rental" },
  description: "Compare rental cars for your Sabah trip. Choose pickup at Kota Kinabalu Airport or in the city, get an estimate and request a car.",
  robots: { index: false, follow: false }, // The catalogue is still illustrative.
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-MY">
      <body className="min-h-screen flex flex-col">
        <ConditionalLayout>{children}</ConditionalLayout>
      </body>
    </html>
  );
}
