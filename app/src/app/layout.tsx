import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Quorum — 多角色投研終端',
  description: '平行人設 Subagents + 主持人彙整的 BYOK 多角色投研分析終端',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body className="antialiased" style={{ fontFamily: 'var(--aw-font-sans)' }}>{children}</body>
    </html>
  );
}
