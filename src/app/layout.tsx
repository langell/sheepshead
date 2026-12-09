import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/fraunces';
import '@fontsource/yellowtail';
import './globals.css';
import { ThemeApplier } from '@/components/Settings';
import { SwRegister } from '@/components/SwRegister';

export const metadata: Metadata = {
  title: 'Sheepshead',
  description: 'Five-handed Sheepshead with friends — Jack of Diamonds or Call an Ace.',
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
        {children}
      </body>
    </html>
  );
}
