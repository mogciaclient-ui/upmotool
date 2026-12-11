import "./globals.css";
import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "upmo. | 社内の情報を、AIで一元化。",
  description: "必要な知識に、すぐたどり着く。企業向けナレッジツール upmo.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
