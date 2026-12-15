import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  // Generic on purpose — per-event title/description come from generateMetadata
  // in page.tsx, which reads the active event from the database on each request.
  title: "CSN Signature Events — Book Passes",
  description:
    "Book passes for the next CSN Signature Events night. UPI-verified booking, passes delivered on WhatsApp.",
  icons: {
    icon: "/logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Anton&family=IBM+Plex+Mono:wght@400;600;700&family=Playfair+Display:wght@700;900&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
