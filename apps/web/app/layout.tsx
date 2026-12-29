import type { Metadata } from "next";
import { Noto_Serif_JP, Inter } from "next/font/google";
import localFont from "next/font/local";
import "@ui-sdk/core/web.css";
import "./globals.css";
import "./professional.css";
import "./custom-studio.css";
import "./ai-studio.css";
import "./appearance.css";
import "./midnight.css";
import "./review2-suites.css";
import "./review2-builder.css";
import "./review2-preview.css";
import { InterfaceAppearance } from "~/components/layout/interface-appearance";
import { GlobalProviders } from "~/providers/global";
import { Analytics } from "@vercel/analytics/next";

const notoSerifJP = Noto_Serif_JP({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "900"],
  variable: "--font-noto-serif-jp",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});
const geist = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist",
  display: "swap",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  display: "swap",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: {
    default: "AxeForm — Build, publish, and track forms",
    template: "%s | AxeForm",
  },
  description:
    "Create forms with AI or start with a template. Publish your form, collect responses, and see results in one workspace.",
  keywords: ["form builder", "surveys", "polls", "AxeForm", "forms"],
  icons: {
    icon: "/axeform-logo.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${notoSerifJP.variable} ${inter.variable} ${geist.variable} ${geistMono.variable} antialiased`}
      >
        <GlobalProviders>
          <InterfaceAppearance />
          {children}
        </GlobalProviders>
        {process.env.VERCEL === "1" && <Analytics />}
      </body>
    </html>
  );
}
