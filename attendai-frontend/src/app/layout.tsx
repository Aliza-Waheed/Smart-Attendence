import type { Metadata } from "next";
import { Providers } from "@/components/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "University of Haripur · Smart Attendance",
  description:
    "AI-based attendance system for the University of Haripur: classroom geo-fencing, QR / face verification, " +
    "fake-GPS protection, late / absent reports and automatic notifications.",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
};

// Mobile browsers: tint the address bar with the university green.
export const viewport = { themeColor: "#0B703A", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <Providers>
          <div className="relative z-10">{children}</div>
        </Providers>
      </body>
    </html>
  );
}
