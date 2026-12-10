import type { MetadataRoute } from 'next';

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/rules', '/cards'].map((p) => ({ url: `${site}${p}`, changeFrequency: 'monthly', priority: p === '/' ? 1 : 0.7 }));
}
