import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Bookify — Local-First PDF to Mobile Book',
  description:
    'Transform any scanned or digital PDF into a clean, mobile-first readable book 100% locally in your browser.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Bookify',
  },
};

export const viewport: Viewport = {
  themeColor: '#760009',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&family=Instrument+Sans:wght@400;500;600&family=Space+Mono:wght@400;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#FCF8F8] text-[#1C1B1C] antialiased">
        {children}
      </body>
    </html>
  );
}
