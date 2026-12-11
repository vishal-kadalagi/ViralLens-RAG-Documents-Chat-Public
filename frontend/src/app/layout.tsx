import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'DocuVault AI — Chat With Your Documents',
  description: 'Privacy-first, version-aware RAG document assistant with verified citations',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body
        className="font-sans antialiased min-h-screen bg-[#090a0d] text-zinc-100 selection:bg-amber-500/30 selection:text-amber-100"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
