import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Sheepshead',
    short_name: 'Sheepshead',
    description: 'Five-handed Sheepshead with friends and computer players.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#073d22',
    theme_color: '#073d22',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
