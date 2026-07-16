import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "进度舱 · 任务、学习路线与 DDL 桌面小组件",
  description: "把任务进度、学习路线、课程 DDL 和倒计时固定在桌面，所有数据仅保存在本机。",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.svg", apple: "/favicon.svg" },
  appleWebApp: { capable: true, title: "进度舱", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#5b67f1",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
