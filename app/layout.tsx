import "./globals.css";
import type { Metadata } from "next";
import { Noto_Sans_JP, Space_Grotesk } from "next/font/google";
import { PRODUCTION_ORIGIN } from "../lib/site";

const notoSansJP = Noto_Sans_JP({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-noto-sans-jp",
  preload: false,
});
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-space-grotesk",
  preload: false,
});
export const metadata: Metadata = {
  metadataBase: new URL(PRODUCTION_ORIGIN),
  title: "upmo. | 社内の情報を、AIで一元化。",
  description: "必要な知識に、すぐたどり着く。企業向けナレッジツール upmo.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ja"
      className={`${notoSansJP.variable} ${spaceGrotesk.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
