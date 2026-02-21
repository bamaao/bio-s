import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Biø - Merchant Portal',
  description: 'Accept biometric payments with Solana state channels',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <div className="min-h-screen bg-gradient-to-br from-bio-dark via-slate-900 to-bio-dark">
          {children}
        </div>
      </body>
    </html>
  );
}
