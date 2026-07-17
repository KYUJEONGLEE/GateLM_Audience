import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "./globals.css";
import "./audience-experience.css";

export const metadata: Metadata = {
  title: "GateLM AI 서비스 허브",
  description: "업무와 일상 AI 서비스에 적용되는 GateLM 정책을 체험하는 발표용 허브",
  robots: { index: false, follow: false }
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff"
};


export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
