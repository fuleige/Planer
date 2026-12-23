import type { Metadata } from 'next';
import { getDb } from '@/lib/db';
import { appearanceAt } from '@/lib/appearance';
import type { ThemeMode } from '@/lib/planner-types';
import './globals.css';

export const metadata: Metadata = {
  title: '序时 · 事项规划',
  description: '把目标、项目和任务整理成清晰的今日行动。',
  icons: {
    icon: [{ url: '/favicon.png', type: 'image/png', sizes: '64x64' }],
    apple: [{ url: '/app-icon.png', type: 'image/png', sizes: '512x512' }],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const mode = await getDb().prepare("SELECT theme FROM user_preferences WHERE id = 'default'").first<ThemeMode>('theme') ?? 'auto';
  return (
    <html lang="zh-CN" data-appearance={mode} className={appearanceAt(mode).dark ? 'dark' : undefined}>
      <body>{children}</body>
    </html>
  );
}
