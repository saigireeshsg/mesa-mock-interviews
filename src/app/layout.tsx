import "./globals.css";
import { Inter } from "next/font/google";
import type { Viewport } from "next";
import { Pwa } from "@/components/pwa";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata = {
  title: "Mock Interview Prep",
  description: "Book mocks, prep, and give or read feedback.",
  appleWebApp: { capable: true, title: "Interview Prep", statusBarStyle: "default" as const },
};

export const viewport: Viewport = { themeColor: "#141414", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}<Pwa /></body>
    </html>
  );
}
