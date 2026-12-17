import type { Metadata } from 'next';
import { Schibsted_Grotesk, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const display = Schibsted_Grotesk({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--font-display' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '600', '700'], variable: '--font-mono' });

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
