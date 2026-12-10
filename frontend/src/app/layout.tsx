import type { Metadata } from 'next';
import './globals.css';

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
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased min-h-screen bg-zinc-950 text-zinc-100" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
