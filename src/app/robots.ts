import type { MetadataRoute } from 'next';

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000';

export default function robots(): MetadataRoute.Robots {
  // Tables and the API are private to the people playing.
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/room/', '/play'] }], sitemap: `${site}/sitemap.xml` };
}
