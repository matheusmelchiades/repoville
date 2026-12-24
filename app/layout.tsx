import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

// Served from the repo: next/font/google downloads at build time, and an odd answer from Google broke deploys.
const display = localFont({ src: './fonts/schibsted-grotesk.woff2', weight: '400 900', variable: '--font-display' });
const mono = localFont({ src: './fonts/jetbrains-mono.woff2', weight: '100 800', variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'RepoVille',
  description: 'An open 3D city where every public GitHub repository becomes a building.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
