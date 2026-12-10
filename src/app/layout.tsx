import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/fraunces';
import '@fontsource/yellowtail';
import './globals.css';
import { ThemeApplier } from '@/components/Settings';
import { SwRegister } from '@/components/SwRegister';
import { ErrorReporter } from '@/components/ErrorReporter';
import { Analytics } from '@vercel/analytics/next';

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: 'Sheepshead: five-handed, Wisconsin style',
  description: 'Play five-handed Sheepshead with friends on your phone. Jack of Diamonds or Call an Ace, Leasters, cracking, and computer players for empty seats.',
  openGraph: {
    title: 'Sheepshead', description: 'Five-handed Sheepshead with friends. Computer players take any empty seats.',
    images: [{ url: '/og.jpg', width: 1200, height: 630, alt: 'Sheepshead card table' }], type: 'website',
  },
  twitter: { card: 'summary_large_image', images: ['/og.jpg'] },
  appleWebApp: { capable: true, title: 'Sheepshead', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: 'cover', themeColor: '#170f0a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ThemeApplier />
        <SwRegister />
        <ErrorReporter />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
