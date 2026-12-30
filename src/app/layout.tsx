import type { Metadata } from "next";
import localFont from "next/font/local";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./labs.css";
import Header from "@/components/Header";
import { StudySync } from "@/lib/progress";

const exposure = localFont({
  src: [
    { path: "../fonts/Exposure-Regular.ttf", weight: "400", style: "normal" },
    { path: "../fonts/Exposure-Italic.ttf", weight: "400", style: "italic" },
    { path: "../fonts/Exposure-Bold.ttf", weight: "700", style: "normal" },
    { path: "../fonts/Exposure-BoldItalic.ttf", weight: "700", style: "italic" },
  ],
  variable: "--font-exposure",
  adjustFontFallback: "Times New Roman",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "System Reliability Theory", template: "%s · System Reliability Theory" },
  description: "Sixteen field lessons in the reliability of robot fleets.",
  robots: { index: false, follow: false },
};
// Dark unless the reader has switched to light.
const theme = `var t="dark";try{if(localStorage.getItem("reliability.theme")==="light")t="light"}catch{}document.documentElement.dataset.theme=t`;
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={[exposure.variable, GeistMono.variable, GeistSans.variable].join(" ")}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
      </head>
      <body>
        <a className="skip-nav" href="#main">
          Skip to content
        </a>
        <Header />
        <StudySync />
        <div id="main">{children}</div>
      </body>
    </html>
  );
}
