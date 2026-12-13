import "./globals.css";
import { Inter } from "next/font/google";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata = {
  title: "Mesa Mock Interviews",
  description: "The placement team's workspace for mock interviews: onboard interviewers and track every mock they run.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}
