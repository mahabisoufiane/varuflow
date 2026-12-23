import type { Viewport } from "next";
import localFont from "next/font/local";
import "./auth.css";

// The same typeface as the website (OFL, licence beside it).
const bricolage = localFont({
  src: [
    { path: "../../../fonts/bricolage.ttf", weight: "400" },
    { path: "../../../fonts/bricolage-bold.ttf", weight: "700" },
  ],
  variable: "--font-bricolage",
  display: "swap",
});

export const viewport: Viewport = { themeColor: "#2a34d9" };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className={`auth ${bricolage.variable}`}>{children}</div>;
}
