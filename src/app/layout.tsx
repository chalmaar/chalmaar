import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "777 Vegas Night — ELITE EVENTS × CSN Signature | TERRA, Chh. Sambhajinagar",
  description:
    "777 Vegas Night — Saturday, 12 December 2026, 8 PM onwards at TERRA, Chhatrapati Sambhajinagar. Early bird full-cover passes: Couple ₹1999, Male ₹1799, Female ₹999. Presented by ELITE EVENTS in association with CSN Signature Events. Casino-inspired themed party — entertainment only, no real gambling.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Anton&family=IBM+Plex+Mono:wght@400;600;700&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
